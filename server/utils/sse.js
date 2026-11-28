import { getCurrentUserId } from './userContext.js';

// Map<userId, Set<res>> so SSE events are strictly isolated per user!
const clientsByUser = new Map();

export function addSseClient(res, explicitUserId = null) {
  const userId = explicitUserId || getCurrentUserId();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, userId, time: new Date().toISOString() })}\n\n`);

  let set = clientsByUser.get(userId);
  if (!set) {
    set = new Set();
    clientsByUser.set(userId, set);
  }
  set.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      set.delete(res);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    set.delete(res);
    if (set.size === 0) clientsByUser.delete(userId);
  });
}

export function broadcastEvent(event, payload, explicitUserId = null) {
  const userId = explicitUserId || getCurrentUserId();
  const set = clientsByUser.get(userId);
  if (!set || set.size === 0) return;

  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    try {
      res.write(frame);
    } catch {
      set.delete(res);
    }
  }
}
