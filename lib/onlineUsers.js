// ============================================================
//  Online Users — simple in-memory tracker.
//  Records the last-seen timestamp per session ID, pruned
//  every PRUNE_MS. "Online" = seen within WINDOW_MS.
// ============================================================

const WINDOW_MS = 5 * 60 * 1000;  // 5 minutes
const PRUNE_MS  = 60 * 1000;      // prune every 60 s

const _seen = new Map(); // sessionId → lastSeenTimestamp

function touch(sessionId) {
  if (sessionId) _seen.set(sessionId, Date.now());
}

function count() {
  const cutoff = Date.now() - WINDOW_MS;
  let n = 0;
  for (const ts of _seen.values()) if (ts > cutoff) n++;
  return n;
}

function cleanup() {
  const cutoff = Date.now() - WINDOW_MS;
  for (const [id, ts] of _seen) if (ts <= cutoff) _seen.delete(id);
}

setInterval(cleanup, PRUNE_MS).unref();

module.exports = { touch, count };
