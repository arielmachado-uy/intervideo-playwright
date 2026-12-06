// Central place for env-driven configuration.
const BUGS = new Set(
  (process.env.BUGS ?? '').split(',').map((b) => b.trim()).filter(Boolean),
);

const KNOWN_BUGS = [
  'duplicate-vote-button',
  'slow-votes',
  'double-vote',
  'stale-results',
  'cookie-banner',
  'video-404',
  'paywall-leak',
];
for (const bug of BUGS) {
  if (!KNOWN_BUGS.includes(bug)) {
    console.warn(`[intervideo] Unknown bug "${bug}" ignored. Known: ${KNOWN_BUGS.join(', ')}`);
  }
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`[intervideo] Missing env var ${name}. Copy .env.example to .env.`);
    process.exit(1);
  }
  return value;
}

const USERS = [
  { email: requireEnv('VIEWER_EMAIL'), password: requireEnv('VIEWER_PASSWORD'), role: 'viewer' },
  { email: requireEnv('ADMIN_EMAIL'), password: requireEnv('ADMIN_PASSWORD'), role: 'admin' },
];

// Live event start: LIVE_AT (ISO date) or, by default, 5 minutes after the server starts.
const LIVE_AT = process.env.LIVE_AT
  ? new Date(process.env.LIVE_AT)
  : new Date(Date.now() + 5 * 60 * 1000);

module.exports = {
  PORT: Number(process.env.PORT ?? 3000),
  IS_PROD: process.env.NODE_ENV === 'production',
  hasBug: (name) => BUGS.has(name),
  activeBugs: [...BUGS],
  USERS,
  LIVE_AT,
};
