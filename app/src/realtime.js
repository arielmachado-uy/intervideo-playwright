// WebSocket server at /ws?eventId=demo. Clients are grouped by eventId ("rooms").
// Messages are JSON: { type, payload }.
//   poll_started    { poll }
//   poll_closed     { pollId }
//   results_updated { pollId, totalVotes, results }
//   viewer_count    { count }
const { WebSocketServer } = require('ws');
const { hasBug } = require('./config');

const rooms = new Map(); // eventId -> Set<WebSocket>

function attachRealtime(httpServer, getUserFromCookie) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') return socket.destroy();
    if (!getUserFromCookie(req.headers.cookie)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return socket.destroy();
    }
    const eventId = url.searchParams.get('eventId') || 'demo';
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!rooms.has(eventId)) rooms.set(eventId, new Set());
      rooms.get(eventId).add(ws);
      broadcastViewerCount(eventId);
      ws.on('close', () => {
        rooms.get(eventId)?.delete(ws);
        broadcastViewerCount(eventId);
      });
    });
  });
}

function broadcast(eventId, type, payload) {
  const message = JSON.stringify({ type, payload });
  for (const ws of rooms.get(eventId) ?? []) {
    if (ws.readyState === ws.OPEN) ws.send(message);
  }
}

function broadcastViewerCount(eventId) {
  broadcast(eventId, 'viewer_count', { count: rooms.get(eventId)?.size ?? 0 });
}

module.exports = {
  attachRealtime,
  emitPollStarted: (poll) => broadcast(poll.eventId, 'poll_started', { poll }),
  emitPollClosed: (poll) => broadcast(poll.eventId, 'poll_closed', { pollId: poll.id }),
  emitResultsUpdated: (eventId, results) => {
    if (hasBug('stale-results')) return;
    broadcast(eventId, 'results_updated', results);
  },
};
