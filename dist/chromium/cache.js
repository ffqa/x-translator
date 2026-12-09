// @ts-check
// Tiny LRU-ish translation cache (background-owned, shared by all tabs).
// Key includes target + priority so flipping engines never serves stale results.
// In-memory only: service workers may evict it, but within a session the
// toggle-off → toggle-on round-trip never hits network twice.
/** @param {number} [max] */
export function createCache(max = 500) {
  /** @type {Map<string, { texts: string[], engine: string }>} */
  const m = new Map();
  return {
    size: () => m.size,
    /** @param {string} key */
    get: (key) => {
      const hit = m.get(key);
      if (hit) {
        m.delete(key);
        m.set(key, hit); // refresh recency
      }
      return hit;
    },
    /** @param {string} key @param {{ texts: string[], engine: string }} val */
    set: (key, val) => {
      if (m.has(key)) m.delete(key);
      m.set(key, val);
      while (m.size > max) {
        const oldest = m.keys().next().value;
        if (oldest === undefined) break;
        m.delete(oldest);
      }
    },
    clear: () => m.clear(),
  };
}
/** @param {string} text @param {string} target @param {string} priority */
export function cacheKey(text, target, priority) {
  return `${target}::${priority}::${text.length > 2000 ? text.slice(0, 2000) + "#" + text.length : text}`;
}
/**
 * Dedupe repeated paragraphs (nav/footer boilerplate): first-occurrence order
 * kept; map[i] = uniq index of texts[i]. One network call per unique text.
 * @param {string[]} texts
 * @returns {{ uniq: string[], map: number[] }}
 */
export function dedupeTexts(texts) {
  const map = new Array(texts.length);
  const uniq = [];
  const seen = new Map();
  texts.forEach((t, i) => {
    let k = seen.get(t);
    if (k === undefined) {
      k = uniq.length;
      seen.set(t, k);
      uniq.push(t);
    }
    map[i] = k;
  });
  return { uniq, map };
}
