const eventId = decodeURIComponent(location.pathname.split('/').pop() || 'demo');
const pollSection = document.querySelector('section[aria-label="Poll"]');
const pollBody = document.getElementById('poll-body');

let bugs = [];
let currentPoll = null; // { id, question, options, ... }
let myVote = null;      // option the current user voted for, or null
// Bumped by every realtime poll event, so a slower initial fetch can tell it is stale.
let pollEventCount = 0;
let shopStatus = 'loading'; // exposed as data-ads on the overlay, so tests can tell "no ads" from "not loaded yet"

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// ---------- Countdown banner (Date + setInterval: practice for page.clock) ----------
function startCountdown(liveAt) {
  const banner = document.getElementById('live-banner');
  const target = new Date(liveAt).getTime();
  const tick = () => {
    const remainingMs = target - Date.now();
    if (remainingMs <= 0) {
      banner.textContent = "We're live!";
      banner.classList.add('is-live');
      clearInterval(timer);
      return;
    }
    const totalSeconds = Math.ceil(remainingMs / 1000);
    const mm = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const ss = String(totalSeconds % 60).padStart(2, '0');
    banner.textContent = `Live event starts in ${mm}:${ss}`;
  };
  const timer = setInterval(tick, 1000);
  tick();
}

// ---------- Video + "Shop this look" (practice: seek vs clock) ----------
// Ads come from the admin (GET /api/ads). The overlay shows the latest ad whose showAt the video
// has reached, so an event can run a sequence of products along the video.
const video = document.getElementById('video');
let ads = []; // sorted by showAt

function renderShop() {
  const shop = document.getElementById('shop');
  const current = ads.findLast((ad) => video.currentTime >= ad.showAt);
  shop.classList.toggle('hidden', !current);
  if (!current) return;
  document.getElementById('shop-product').textContent = `${current.product} · ${formatPrice(current.price)}`;
  document.getElementById('shop-link').href = current.url;
}

async function loadAds() {
  try {
    const data = await api('GET', `/api/ads?eventId=${encodeURIComponent(eventId)}`);
    ads = data.ads.toSorted((a, b) => a.showAt - b.showAt);
    shopStatus = 'loaded';
  } catch {
    ads = []; // Ads are secondary: a failure must not break the video or the poll.
    shopStatus = 'error';
  }
  renderShop(); // the video may already be past an ad's second
  // Set after renderShop: "loaded" means the ads are applied to the overlay, not just fetched.
  document.getElementById('shop').dataset.ads = shopStatus;
}

function setupVideo() {
  const showError = () => document.getElementById('video-error').classList.remove('hidden');
  video.addEventListener('error', showError);
  if (video.error) showError();
  video.addEventListener('timeupdate', renderShop);
}

// ---------- Poll overlay ----------
function renderState(html) {
  pollBody.innerHTML = html;
}

function renderEmpty() {
  renderState('<p>No active polls</p>');
}

function renderError(message = 'Something went wrong') {
  renderState(`
    <p role="alert">${escapeHtml(message)}</p>
    <button type="button" id="poll-retry">Try again</button>`);
  document.getElementById('poll-retry').addEventListener('click', loadActivePoll);
}

function renderQuestion(poll) {
  // Bug "duplicate-vote-button": every option is rendered twice.
  const copies = bugs.includes('duplicate-vote-button') ? 2 : 1;
  const buttons = poll.options
    .flatMap((o) => Array(copies).fill(`<button type="button" data-option="${escapeHtml(o)}">${escapeHtml(o)}</button>`))
    .join('');
  renderState(`
    <h2>${escapeHtml(poll.question)}</h2>
    <div class="options" role="group" aria-label="Options">${buttons}</div>
    <p id="vote-status" aria-live="polite"></p>`);
  pollBody.querySelectorAll('button[data-option]').forEach((btn) =>
    btn.addEventListener('click', () => submitVote(btn.dataset.option)));
}

function renderResults({ question, totalVotes, results }) {
  const items = results.map(({ option, votes }) => {
    const pct = totalVotes ? Math.round((votes / totalVotes) * 100) : 0;
    return `<li><span>${escapeHtml(option)}</span> <span>${votes} ${votes === 1 ? 'vote' : 'votes'} · ${pct}%</span></li>`;
  }).join('');
  renderState(`
    <h2>${escapeHtml(question)}</h2>
    <ul aria-label="Results">${items}</ul>
    <p>Total votes: ${totalVotes}</p>
    <p>You voted: ${escapeHtml(myVote)}</p>`);
}

async function submitVote(option) {
  pollBody.querySelectorAll('button[data-option]').forEach((b) => { b.disabled = true; });
  document.getElementById('vote-status').textContent = 'Submitting vote…';
  try {
    const results = await api('POST', `/api/polls/${currentPoll.id}/votes`, { option });
    myVote = option;
    renderResults(results);
  } catch (err) {
    renderError(err.status === 409 ? err.message : 'Something went wrong');
  }
}

async function loadActivePoll() {
  const eventsBefore = pollEventCount;
  renderState('<p>Loading poll…</p>');
  try {
    const data = await api('GET', `/api/polls/active?eventId=${encodeURIComponent(eventId)}`);
    // A poll_started / poll_closed arrived while this request was in flight: it is newer, keep it.
    if (pollEventCount !== eventsBefore) return;
    currentPoll = data.poll;
    myVote = data.myVote;
    if (!currentPoll) return renderEmpty();
    if (myVote) {
      const results = await api('GET', `/api/polls/${currentPoll.id}/results`);
      // Same guard after the second request: an event may have arrived while it was in flight.
      if (pollEventCount !== eventsBefore) return;
      return renderResults(results);
    }
    renderQuestion(currentPoll);
  } catch {
    if (pollEventCount !== eventsBefore) return;
    renderError();
  }
}

function addCookieBanner() {
  // Bug "cookie-banner": covers the poll overlay until accepted.
  const banner = document.createElement('div');
  banner.className = 'cookie-banner';
  banner.innerHTML = `
    <p>We use cookies to improve your experience.</p>
    <button type="button">Accept cookies</button>`;
  banner.querySelector('button').addEventListener('click', () => banner.remove());
  pollSection.append(banner);
}

// ---------- Realtime: the overlay only updates through WebSocket events ----------
function connectRealtime() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws?eventId=${encodeURIComponent(eventId)}`);
  ws.addEventListener('message', (event) => {
    const { type, payload } = JSON.parse(event.data);
    switch (type) {
      case 'viewer_count':
        document.querySelector('[data-testid="viewer-count"]').textContent = String(payload.count);
        break;
      case 'poll_started':
        pollEventCount++;
        currentPoll = payload.poll;
        myVote = null;
        renderQuestion(currentPoll);
        break;
      case 'poll_closed':
        pollEventCount++;
        if (currentPoll?.id === payload.pollId) {
          currentPoll = null;
          myVote = null;
          renderEmpty();
        }
        break;
      case 'results_updated':
        // Results are only visible after the user has voted.
        if (currentPoll?.id === payload.pollId && myVote) renderResults(payload);
        break;
    }
  });
  ws.addEventListener('close', () => setTimeout(connectRealtime, 1000));
}

// ---------- Paywall + fake checkout ----------
// The page only decides what to draw. The server is what protects the video: it answers 402 on
// /media/:eventId/video.webm until the user has a purchase for the event.
let currentUser = null; // null until boot; stays null for a visitor who is not signed in
const player = document.getElementById('player');
const paywall = document.getElementById('paywall');
const buyButton = document.getElementById('paywall-buy');
const checkoutForm = document.getElementById('checkout-form');
const checkoutError = document.getElementById('checkout-error');
const checkoutStatus = document.getElementById('checkout-status');
const payButton = document.getElementById('checkout-pay');

function showCheckout(open) {
  checkoutForm.classList.toggle('hidden', !open);
  buyButton.classList.toggle('hidden', open);
  checkoutError.classList.add('hidden');
  checkoutStatus.textContent = '';
  if (!open) checkoutForm.reset();
}

function showPaywall({ name, price }) {
  const amount = formatPrice(price);
  document.getElementById('paywall-name').textContent = name;
  document.getElementById('paywall-price').textContent = `Unlock the full event for ${amount}.`;
  payButton.textContent = `Pay ${amount}`;
  paywall.classList.remove('hidden');
  player.dataset.access = 'locked';
}

// Buying needs an account: a visitor signs in first and comes back to this event.
buyButton.addEventListener('click', () => (currentUser ? showCheckout(true) : location.assign(loginUrl())));
document.getElementById('checkout-cancel').addEventListener('click', () => showCheckout(false));

checkoutForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  checkoutError.classList.add('hidden');
  checkoutStatus.textContent = 'Processing payment…';
  payButton.disabled = true;
  try {
    await api('POST', `/api/events/${encodeURIComponent(eventId)}/purchases`, Object.fromEntries(new FormData(checkoutForm)));
  } catch (err) {
    // 400 (validation), 402 (declined) and 409 (already purchased) carry a message for the buyer.
    checkoutError.textContent = [400, 402, 409].includes(err.status) ? err.message : 'Something went wrong';
    checkoutError.classList.remove('hidden');
    checkoutStatus.textContent = '';
    payButton.disabled = false;
    return;
  }
  paywall.classList.add('hidden');
  document.getElementById('purchase-status').classList.remove('hidden');
  await startContent();
});

// ---------- Content: video, poll and ads. Only runs once access is granted. ----------
async function startContent() {
  video.src = `/media/${encodeURIComponent(eventId)}/video.webm`;
  player.dataset.access = 'granted';
  if (bugs.includes('cookie-banner')) addCookieBanner();
  // Subscribe first so no poll_started event is lost while the initial fetch is in flight.
  connectRealtime();
  await Promise.all([loadActivePoll(), loadAds()]);
}

// ---------- Boot ----------
(async () => {
  document.getElementById('event-title').textContent = `Event: ${eventId}`;
  setupVideo();
  let access;
  try {
    currentUser = await renderTopbar();
    const config = await api('GET', '/api/config');
    bugs = config.bugs;
    startCountdown(config.liveAt);
    access = await api('GET', `/api/events/${encodeURIComponent(eventId)}/access`);
  } catch {
    location.assign(loginUrl());
    return;
  }
  if (access.hasAccess) return startContent();
  // The paywall is public, so a visitor sees what the event costs before signing in.
  if (access.paywall) return showPaywall(access.paywall);
  // A free event still needs an account (polls and votes belong to a user).
  location.assign(loginUrl());
})();
