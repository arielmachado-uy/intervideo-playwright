// Intervideo: tiny interactive-video app used as the system under test.
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const express = require('express');
const config = require('./src/config');
const store = require('./src/store');
const realtime = require('./src/realtime');

const app = express();
app.use(express.json());
const PUBLIC = path.join(__dirname, 'public');
// Outside `public` on purpose: express.static must never serve the video, or the paywall is decorative.
const VIDEO = path.join(__dirname, 'media', 'sample.webm');

// ---------- Sessions (in memory, cookie "sid") ----------
const sessions = new Map(); // sid -> user

function parseCookies(header = '') {
  return Object.fromEntries(
    header.split(';').map((c) => c.trim().split('=')).filter(([k]) => k).map(([k, v]) => [k, decodeURIComponent(v ?? '')]),
  );
}
const getUserFromCookie = (header) => sessions.get(parseCookies(header).sid) ?? null;

app.use((req, _res, next) => {
  req.user = getUserFromCookie(req.headers.cookie);
  next();
});

const requireApiAuth = (req, res, next) =>
  req.user ? next() : res.status(401).json({ error: 'Not authenticated' });
const requireApiAdmin = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin role required' });
  next();
};
const requirePageAuth = (req, res, next) =>
  req.user ? next() : res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);

// ---------- Video (behind the paywall) ----------
// The paywall is enforced here, on the file itself. Hiding the player in the page is only cosmetic:
// anyone can request this URL directly.
app.get('/media/:eventId/video.webm', (req, res) => {
  // Never let a shared cache or the browser replay the video to someone who lost access.
  res.set('Cache-Control', 'private, no-store');
  if (config.hasBug('video-404')) return res.status(404).send('Not found');
  if (!req.user) return res.status(401).send('Not authenticated');
  // Bug "paywall-leak": the file is served without checking the purchase.
  if (!config.hasBug('paywall-leak') && !store.getAccess(req.params.eventId, req.user).hasAccess) {
    return res.status(402).send('Payment required');
  }
  // sendFile answers Range requests, which is what lets the player seek.
  res.sendFile(VIDEO, { cacheControl: false, headers: { 'Cache-Control': 'private, no-cache' } });
});

// ---------- Pages ----------
app.get('/', (req, res) => res.redirect(req.user?.role === 'admin' ? '/admin' : '/watch/demo'));
app.get('/login', (_req, res) => res.sendFile(path.join(PUBLIC, 'login.html')));
// Public: a visitor without a session sees the paywall of the event. The video file is not public.
app.get('/watch/:eventId', (_req, res) => res.sendFile(path.join(PUBLIC, 'watch.html')));
app.get('/admin', requirePageAuth, (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).sendFile(path.join(PUBLIC, 'forbidden.html'));
  res.sendFile(path.join(PUBLIC, 'admin.html'));
});
app.use(express.static(PUBLIC, { index: false }));

// ---------- API: auth & config ----------
app.post('/api/login', (req, res) => {
  const { email, password } = req.body ?? {};
  const user = config.USERS.find((u) => u.email === email && u.password === password);
  if (!user) return res.status(401).json({ error: 'Invalid email or password' });
  const sid = crypto.randomUUID();
  sessions.set(sid, { email: user.email, role: user.role });
  res.cookie('sid', sid, { httpOnly: true, sameSite: 'lax', path: '/' });
  res.json({ user: { email: user.email, role: user.role } });
});

app.post('/api/logout', (req, res) => {
  sessions.delete(parseCookies(req.headers.cookie).sid);
  res.clearCookie('sid', { path: '/' });
  res.status(204).end();
});

app.get('/api/me', requireApiAuth, (req, res) => res.json({ user: req.user }));

// Public: the watch page needs it before anyone signs in.
app.get('/api/config', (_req, res) =>
  res.json({ liveAt: config.LIVE_AT.toISOString(), bugs: config.activeBugs }),
);

// ---------- API: polls ----------
const route = (handler) => (req, res) => {
  try {
    handler(req, res);
  } catch (err) {
    if (err instanceof store.ApiError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
};

app.get('/api/polls', requireApiAuth, route((req, res) => {
  res.json({ polls: store.listPolls(req.query.eventId) });
}));

app.get('/api/polls/active', requireApiAuth, route((req, res) => {
  const poll = store.getActivePoll(req.query.eventId || 'demo');
  res.json({ poll, myVote: poll ? store.getMyVote(poll.id, req.user.email) : null });
}));

app.post('/api/polls', requireApiAdmin, route((req, res) => {
  res.status(201).json({ poll: store.createPoll(req.body ?? {}) });
}));

app.post('/api/polls/:id/start', requireApiAdmin, route((req, res) => {
  const poll = store.startPoll(req.params.id);
  realtime.emitPollStarted(poll);
  res.json({ poll });
}));

app.post('/api/polls/:id/close', requireApiAdmin, route((req, res) => {
  const poll = store.closePoll(req.params.id);
  realtime.emitPollClosed(poll);
  res.json({ poll });
}));

app.delete('/api/polls/:id', requireApiAdmin, route((req, res) => {
  const poll = store.deletePoll(req.params.id);
  if (poll.status === 'active') realtime.emitPollClosed(poll);
  res.status(204).end();
}));

app.post('/api/polls/:id/votes', requireApiAuth, route((req, res) => {
  const results = store.vote(req.params.id, req.user.email, req.body?.option);
  const { eventId } = store.getPoll(req.params.id);
  realtime.emitResultsUpdated(eventId, results);
  const delay = config.hasBug('slow-votes') ? 8000 : 0;
  setTimeout(() => res.status(201).json(results), delay);
}));

app.get('/api/polls/:id/results', requireApiAuth, route((req, res) => {
  res.json(store.getResults(req.params.id));
}));

// ---------- API: shopping ads ----------
app.get('/api/ads', requireApiAuth, route((req, res) => {
  res.json({ ads: store.listAds(req.query.eventId) });
}));

app.post('/api/ads', requireApiAdmin, route((req, res) => {
  res.status(201).json({ ad: store.createAd(req.body ?? {}) });
}));

app.delete('/api/ads/:id', requireApiAdmin, route((req, res) => {
  store.deleteAd(req.params.id);
  res.status(204).end();
}));

// ---------- API: paywall and purchases ----------
// Public: without a session it answers hasAccess false, with the paywall to show (if any).
app.get('/api/events/:eventId/access', route((req, res) => {
  res.json(store.getAccess(req.params.eventId, req.user));
}));

app.get('/api/paywalls', requireApiAdmin, route((_req, res) => {
  res.json({ paywalls: store.listPaywalls() });
}));

app.put('/api/events/:eventId/paywall', requireApiAdmin, route((req, res) => {
  res.json({ paywall: store.setPaywall(req.params.eventId, req.body ?? {}) });
}));

app.delete('/api/events/:eventId/paywall', requireApiAdmin, route((req, res) => {
  store.deletePaywall(req.params.eventId);
  res.status(204).end();
}));

app.post('/api/events/:eventId/purchases', requireApiAuth, route((req, res) => {
  res.status(201).json({ purchase: store.purchase(req.params.eventId, req.user, req.body ?? {}) });
}));

// ---------- API: test helpers ----------
if (!config.IS_PROD) {
  app.post('/api/test/reset', (_req, res) => {
    store.reset();
    res.status(204).end();
  });
}

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- Start ----------
const server = http.createServer(app);
realtime.attachRealtime(server, getUserFromCookie);
server.listen(config.PORT, () => {
  console.log(`[intervideo] http://localhost:${config.PORT}`);
  console.log(`[intervideo] live at ${config.LIVE_AT.toISOString()}`);
  console.log(`[intervideo] bugs: ${config.activeBugs.join(', ') || 'none'}`);
  if (process.env.OPEN_BROWSER === '1') openBrowser(`http://localhost:${config.PORT}`);
});

// Opens the UI in the default browser. Only `npm run app` sets OPEN_BROWSER;
// Playwright's webServer and CI use `npm run app:serve`, which never opens one.
function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.on('error', () => console.log(`[intervideo] could not open a browser; go to ${url}`));
  child.unref();
}
