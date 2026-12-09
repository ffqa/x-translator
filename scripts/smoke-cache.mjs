// @ts-check
// Smoke test: background translation cache (pure logic, no DOM).
import { createCache, cacheKey } from "../packages/core/src/cache.js";
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
const c = createCache(3);
ok(c.get("a") === undefined, "miss returns undefined");
c.set("a", { texts: ["A"], engine: "free" });
c.set("b", { texts: ["B"], engine: "free" });
ok(c.get("a")?.texts[0] === "A", "hit returns value");
c.set("c", { texts: ["C"], engine: "byok" });
c.set("d", { texts: ["D"], engine: "byok" }); // over capacity: evict oldest (b; a was refreshed)
ok(c.get("b") === undefined, "LRU evicts stalest");
ok(c.get("a")?.texts[0] === "A", "recently used survives");
ok(c.size() === 3, "capacity held");
ok(cacheKey("x", "zh-CN", "free") !== cacheKey("x", "zh-CN", "byok"), "priority in key");
ok(cacheKey("x", "zh-CN", "free") !== cacheKey("x", "en", "free"), "target in key");
ok(cacheKey("y".repeat(5000), "zh-CN", "free").length < 2200, "long text key truncated");
process.exit(failures ? 1 : 0);
