// @ts-check
// Single-word dictionary lookup: a bare translation of "hello" is useless, so
// single words get a structured entry (phonetic + senses + examples) from the
// user's own model. Free engines can't do this — they fall back to plain text.
/** A "word" = short, single token (no inner spaces; CJK counts as one token).
 * @param {string} text */
export function isSingleWord(text) {
  const t = String(text || "").trim();
  if (!t) return false;
  if (t.length > 40) return false;
  if (/\s/.test(t)) return false; // phrases go through the normal path
  return /[\p{L}]/u.test(t);
}
/** @param {string} word @param {string} target */
export function dictSystemPrompt(word, target) {
  return [
    `You are a bilingual dictionary. Explain the ${/^(zh)/i.test(target) ? "Chinese" : target} meaning of the given word.`,
    "Reply with ONLY strict JSON, no markdown fence, no commentary, using this shape:",
    '{"word":"<the word>","phonetic":"<IPA or pinyin, or empty>","pos":"<part of speech, short>","senses":["<sense 1>","<sense 2>"],"examples":[{"src":"<example in source language>","dst":"<example translation>"}]}',
    "2-4 senses, 1-2 short examples. Keep each sense under 30 characters.",
  ].join(" ");
}
/** Lenient parse of the model reply → normalized entry or null.
 * @param {string} content @param {string} fallbackWord */
export function parseDictReply(content, fallbackWord) {
  const raw = String(content || "").trim();
  const candidates = [raw, raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")];
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === "object") {
        const senses = Array.isArray(v.senses)
          ? v.senses.map((s) => String(typeof s === "string" ? s : (s?.meaning ?? ""))).filter(Boolean)
          : [];
        const examples = Array.isArray(v.examples)
          ? v.examples
              .map((e) => ({ src: String(e?.src ?? ""), dst: String(e?.dst ?? "") }))
              .filter((e) => e.src || e.dst)
          : [];
        if (!senses.length && !examples.length && !v.phonetic) return null;
        return {
          word: String(v.word || fallbackWord),
          phonetic: String(v.phonetic || ""),
          pos: String(v.pos || ""),
          senses,
          examples,
        };
      }
    } catch {
      /* next candidate */
    }
  }
  return null;
}
