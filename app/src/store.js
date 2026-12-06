// In-memory data. Everything is lost on restart (and on POST /api/test/reset).
const { hasBug } = require('./config');

let polls = new Map();
let nextId = 1;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function toPublic(poll) {
  const { votes, ...rest } = poll;
  return rest;
}

function getPoll(id) {
  const poll = polls.get(id);
  if (!poll) throw new ApiError(404, `Poll ${id} not found`);
  return poll;
}

function listPolls(eventId) {
  return [...polls.values()]
    .filter((p) => !eventId || p.eventId === eventId)
    .map(toPublic);
}

function getActivePoll(eventId) {
  return [...polls.values()].find((p) => p.eventId === eventId && p.status === 'active');
}

function createPoll({ question, options, eventId }) {
  if (typeof question !== 'string' || !question.trim()) {
    throw new ApiError(400, 'Question is required');
  }
  const cleanOptions = Array.isArray(options)
    ? options.filter((o) => typeof o === 'string').map((o) => o.trim()).filter(Boolean)
    : [];
  if (cleanOptions.length < 2) {
    throw new ApiError(400, 'At least 2 options are required');
  }
  if (new Set(cleanOptions).size !== cleanOptions.length) {
    throw new ApiError(400, 'Options must be unique');
  }
  const poll = {
    id: String(nextId++),
    eventId: (typeof eventId === 'string' && eventId.trim()) || 'demo',
    question: question.trim(),
    options: cleanOptions,
    status: 'draft', // draft -> active -> closed
    createdAt: new Date().toISOString(),
    votes: new Map(), // voter email -> option (or array of options with the double-vote bug)
  };
  polls.set(poll.id, poll);
  return toPublic(poll);
}

function startPoll(id) {
  const poll = getPoll(id);
  if (poll.status !== 'draft') throw new ApiError(409, `Poll is already ${poll.status}`);
  if (getActivePoll(poll.eventId)) {
    throw new ApiError(409, 'Another poll is already active for this event');
  }
  poll.status = 'active';
  return toPublic(poll);
}

function closePoll(id) {
  const poll = getPoll(id);
  if (poll.status !== 'active') throw new ApiError(409, 'Only active polls can be closed');
  poll.status = 'closed';
  return toPublic(poll);
}

function deletePoll(id) {
  const poll = getPoll(id);
  polls.delete(id);
  return toPublic(poll);
}

function vote(id, voter, option) {
  const poll = getPoll(id);
  if (poll.status !== 'active') throw new ApiError(409, 'Poll is not active');
  if (!poll.options.includes(option)) {
    throw new ApiError(400, `Option "${option}" does not exist in this poll`);
  }
  if (poll.votes.has(voter)) {
    if (!hasBug('double-vote')) throw new ApiError(409, 'You have already voted in this poll');
    poll.votes.set(voter, [].concat(poll.votes.get(voter), option));
  } else {
    poll.votes.set(voter, option);
  }
  return getResults(id);
}

function getResults(id) {
  const poll = getPoll(id);
  const counts = Object.fromEntries(poll.options.map((o) => [o, 0]));
  for (const choice of poll.votes.values()) {
    for (const option of [].concat(choice)) counts[option] += 1;
  }
  const totalVotes = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    pollId: poll.id,
    question: poll.question,
    status: poll.status,
    totalVotes,
    results: poll.options.map((option) => ({ option, votes: counts[option] })),
  };
}

function getMyVote(id, voter) {
  const choice = polls.get(id)?.votes.get(voter);
  return choice === undefined ? null : [].concat(choice).at(-1);
}

// ---------- Shopping ads ----------
// An ad is shown on the watch page once the video reaches `showAt` seconds.
let ads = new Map();
let nextAdId = 1;

function getAd(id) {
  const ad = ads.get(id);
  if (!ad) throw new ApiError(404, `Ad ${id} not found`);
  return ad;
}

function listAds(eventId) {
  return [...ads.values()].filter((a) => !eventId || a.eventId === eventId);
}

// Only http(s): the link is rendered as <a href>, and "javascript:..." there would run script.
function isHttpUrl(value) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function createAd({ product, price, url, showAt, eventId }) {
  if (typeof product !== 'string' || !product.trim()) {
    throw new ApiError(400, 'Product is required');
  }
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    throw new ApiError(400, 'Price must be a positive number');
  }
  if (typeof url !== 'string' || !isHttpUrl(url.trim())) {
    throw new ApiError(400, 'Link must be an http(s) URL');
  }
  if (typeof showAt !== 'number' || !Number.isFinite(showAt) || showAt < 0) {
    throw new ApiError(400, 'Show at must be 0 or more seconds');
  }
  const ad = {
    id: String(nextAdId++),
    eventId: (typeof eventId === 'string' && eventId.trim()) || 'demo',
    product: product.trim(),
    price,
    url: url.trim(),
    showAt,
    createdAt: new Date().toISOString(),
  };
  ads.set(ad.id, ad);
  return ad;
}

function deleteAd(id) {
  const ad = getAd(id);
  ads.delete(id);
  return ad;
}

// ---------- Paywalls and purchases ----------
// An event is free unless it has a paywall. `demo` ships with one; tests add their own to a unique
// event (PUT /api/events/:eventId/paywall), so parallel tests never share a purchase.
// A purchase belongs to the user (email), not to the session: it survives sign-out and sign-in.
const CURRENCY = 'USD';
const DEFAULT_PAYWALLS = [['demo', { name: 'Full event access', price: 9.99 }]];
// Test cards, like a payment provider's sandbox. Any other number that passes the Luhn check is accepted.
const DECLINED_CARD = '4000000000000002';

let paywalls = new Map(DEFAULT_PAYWALLS); // eventId -> { name, price }
let purchases = new Map(); // "eventId\nemail" -> purchase
let nextPurchaseId = 1;

const purchaseKey = (eventId, email) => `${eventId}\n${email}`;

function getPaywall(eventId) {
  return paywalls.has(eventId) ? { eventId, ...paywalls.get(eventId), currency: CURRENCY } : null;
}

function listPaywalls() {
  return [...paywalls.keys()].map(getPaywall);
}

// One paywall per event: a one-time price for a named product. Setting it again replaces it.
function setPaywall(eventId, { name, price }) {
  if (typeof name !== 'string' || !name.trim()) throw new ApiError(400, 'Product name is required');
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    throw new ApiError(400, 'Price must be a positive number');
  }
  paywalls.set(eventId, { name: name.trim(), price });
  return getPaywall(eventId);
}

// Removing the paywall also forgets who bought the event, so a test leaves nothing behind.
function deletePaywall(eventId) {
  if (!paywalls.has(eventId)) throw new ApiError(404, `Event ${eventId} has no paywall`);
  paywalls.delete(eventId);
  for (const key of [...purchases.keys()]) {
    if (key.startsWith(`${eventId}\n`)) purchases.delete(key);
  }
}

// Nobody gets in without a session. Admins are staff: they always get in. Everyone else needs a
// purchase when the event has a paywall. `user` is null for a visitor who is not signed in.
function getAccess(eventId, user) {
  const paywall = getPaywall(eventId);
  const purchase = (user && purchases.get(purchaseKey(eventId, user.email))) ?? null;
  return {
    eventId,
    paywall,
    purchase,
    hasAccess: Boolean(user) && (!paywall || user.role === 'admin' || Boolean(purchase)),
  };
}

function passesLuhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

const requiredText = (value) => (typeof value === 'string' ? value.trim() : '');

// Fake payment: validates the form like a real checkout would, then records the purchase.
// Nothing is charged and the card is never stored, only its last 4 digits.
function purchase(eventId, user, body) {
  const paywall = getPaywall(eventId);
  if (!paywall) throw new ApiError(409, 'This event is free');
  if (purchases.has(purchaseKey(eventId, user.email))) {
    throw new ApiError(409, 'You have already purchased this event');
  }

  if (!requiredText(body.cardholderName)) throw new ApiError(400, 'Cardholder name is required');
  const cardNumber = requiredText(body.cardNumber).replace(/[ -]/g, '');
  if (!/^\d{13,19}$/.test(cardNumber) || !passesLuhn(cardNumber)) {
    throw new ApiError(400, 'Card number is invalid');
  }
  const expiry = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(requiredText(body.expiry));
  if (!expiry) throw new ApiError(400, 'Expiry date must be MM/YY');
  // A card is valid through the last day of its expiry month.
  const firstDayAfterExpiry = new Date(2000 + Number(expiry[2]), Number(expiry[1]), 1);
  if (firstDayAfterExpiry <= new Date()) throw new ApiError(400, 'Card has expired');
  if (!/^\d{3,4}$/.test(requiredText(body.cvc))) throw new ApiError(400, 'CVC must be 3 or 4 digits');
  if (!requiredText(body.address)) throw new ApiError(400, 'Address is required');
  if (!requiredText(body.city)) throw new ApiError(400, 'City is required');
  if (!requiredText(body.postalCode)) throw new ApiError(400, 'Postal code is required');
  if (!requiredText(body.country)) throw new ApiError(400, 'Country is required');

  if (cardNumber === DECLINED_CARD) throw new ApiError(402, 'Your card was declined');

  const record = {
    id: String(nextPurchaseId++),
    eventId,
    amount: paywall.price,
    currency: paywall.currency,
    cardLast4: cardNumber.slice(-4),
    createdAt: new Date().toISOString(),
  };
  purchases.set(purchaseKey(eventId, user.email), record);
  return record;
}

function reset() {
  polls = new Map();
  nextId = 1;
  ads = new Map();
  nextAdId = 1;
  paywalls = new Map(DEFAULT_PAYWALLS);
  purchases = new Map();
  nextPurchaseId = 1;
}

module.exports = {
  ApiError, listPolls, getActivePoll: (e) => {
    const p = getActivePoll(e);
    return p ? toPublic(p) : null;
  },
  getPoll: (id) => toPublic(getPoll(id)),
  createPoll, startPoll, closePoll, deletePoll, vote, getResults, getMyVote,
  listAds, createAd, deleteAd,
  getPaywall, listPaywalls, setPaywall, deletePaywall, getAccess, purchase,
  reset,
};
