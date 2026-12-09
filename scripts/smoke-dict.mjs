// @ts-check
// Dictionary helpers: word detection + parsing a model's JSON entry.
// Run: node scripts/smoke-dict.mjs
import { isSingleWord, parseDictReply, dictSystemPrompt } from "../packages/core/src/dict.js";
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
// ---- word detection ----
ok(isSingleWord("hello"), "plain word");
ok(isSingleWord("开发人员"), "CJK word");
ok(!isSingleWord("hello world"), "phrase is not a word");
ok(!isSingleWord("a b"), "two tokens rejected");
ok(!isSingleWord(""), "empty rejected");
ok(!isSingleWord("   "), "whitespace rejected");
ok(!isSingleWord("x".repeat(41)), "overly long token rejected");
ok(!isSingleWord("12345"), "digits-only rejected");
ok(isSingleWord("don't"), "apostrophe word");
ok(isSingleWord("well-known"), "hyphenated word");
// ---- parsing ----
const entry = parseDictReply(
  JSON.stringify({
    word: "hello",
    phonetic: "/həˈləʊ/",
    pos: "int.",
    senses: ["你好", "喂（问候）"],
    examples: [{ src: "Hello there!", dst: "你好！" }],
  }),
  "hello",
);
ok(!!entry, "strict JSON parsed");
ok(entry.word === "hello" && entry.phonetic === "/həˈləʊ/", "word + phonetic kept");
ok(entry.senses.length === 2, "senses kept");
ok(entry.examples[0].dst === "你好！", "example translation kept");
const fenced = parseDictReply('```json\n{"senses":["问候"]}\n```', "hi");
ok(!!fenced && fenced.senses[0] === "问候", "fenced JSON parsed");
const objSenses = parseDictReply('{"senses":[{"meaning":"问候"}]}', "hi");
ok(!!objSenses && objSenses.senses[0] === "问候", "object-shaped senses normalized");
ok(parseDictReply("sorry, I cannot do that", "hi") === null, "prose reply rejected");
ok(parseDictReply('{"foo":1}', "hi") === null, "entry without content rejected");
ok(dictSystemPrompt("hello", "zh-CN").includes("JSON"), "prompt demands JSON");
process.exit(failures ? 1 : 0);
