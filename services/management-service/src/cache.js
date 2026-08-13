const entries = new Map();

const getCache = (key, now = Date.now()) => {
  const entry = entries.get(key);
  if (!entry || entry.expiresAt <= now) {
    entries.delete(key);
    return undefined;
  }
  return entry.value;
};

const setCache = (key, value, ttlMs = 30_000, now = Date.now()) => {
  entries.set(key, { value, expiresAt: now + ttlMs });
  return value;
};

const clearCache = () => entries.clear();

module.exports = { clearCache, getCache, setCache };
