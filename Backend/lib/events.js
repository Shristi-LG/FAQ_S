/**
 * Tiny in-process domain event bus ("SpillTheTea").
 * Features publish events (comment.accepted, query.answered, …); reputation,
 * notifications, Discord, etc. subscribe. Handlers are awaited in order and
 * isolated: one failing handler never breaks the request or other handlers.
 */
const handlers = new Map(); // name → [fn]

function on(name, fn) {
  if (!handlers.has(name)) handlers.set(name, []);
  handlers.get(name).push(fn);
  return () => handlers.set(name, handlers.get(name).filter((f) => f !== fn));
}

async function emit(name, payload = {}) {
  const list = [...(handlers.get(name) || []), ...(handlers.get('*') || [])];
  for (const fn of list) {
    try {
      await fn(payload, name);
    } catch (err) {
      console.error(`Event handler for ${name} failed:`, err.message);
    }
  }
}

module.exports = { on, emit };
