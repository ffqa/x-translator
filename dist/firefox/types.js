// @ts-check
// Engine + options contracts. Platform shells provide the engine (fetch,
// API keys from storage). Core never touches storage directly.
/**
 * @typedef {Object} TranslateEngine
 * @property {(texts: string[], target: string) => Promise<string[]>} translate
 */
/**
 * @typedef {Object} TranslateOptions
 * @property {string} target default "zh-CN"
 * @property {TranslateEngine} engine
 */
