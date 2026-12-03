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

function reset() {
  polls = new Map();
  nextId = 1;
  ads = new Map();
  nextAdId = 1;
}

module.exports = {
  ApiError, listPolls, getActivePoll: (e) => {
    const p = getActivePoll(e);
    return p ? toPublic(p) : null;
  },
  getPoll: (id) => toPublic(getPoll(id)),
  createPoll, startPoll, closePoll, deletePoll, vote, getResults, getMyVote,
  listAds, createAd, deleteAd, reset,
};
