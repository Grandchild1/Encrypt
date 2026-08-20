/**
 * Text statistics: the measuring instruments the cracker aims at a ciphertext.
 *
 * Everything here works on bare A-Z. The quadgram table is the workhorse — a
 * candidate plaintext's fitness is the mean log10 probability of its
 * quadgrams, which is what makes hill-climbing on substitution ciphers work.
 */
import { onlyLetters, mod } from '../support.js';
import { LETTER_PCT, BIGRAM_LOG, QUADGRAMS, TRIGRAMS, COMMON_WORDS } from './english-stats.js';

export { LETTER_PCT, COMMON_WORDS };

/** English index of coincidence; random text sits near 0.0385. */
export const ENGLISH_IC = 0.0667;
export const RANDOM_IC = 1 / 26;

/**
 * Inflates a packed n-gram table into a dense Float32Array indexed by the
 * base-26 value of the n-gram, so scoring is a tight loop with no hashing.
 */
function inflate(table) {
  const size = 26 ** table.n;
  const scores = new Float32Array(size);
  const floor = table.floor;
  scores.fill(floor);
  const step = table.n + 3;
  const scale = table.span / 46655;
  for (let i = 0; i < table.data.length; i += step) {
    let index = 0;
    for (let j = 0; j < table.n; j++) index = index * 26 + (table.data.charCodeAt(i + j) - 65);
    const q = parseInt(table.data.substr(i + table.n, 3), 36);
    scores[index] = floor + q * scale;
  }
  return { scores, floor, n: table.n };
}

let quadCache = null;
let triCache = null;
const quadTable = () => (quadCache ||= inflate(QUADGRAMS));
const triTable = () => (triCache ||= inflate(TRIGRAMS));

/**
 * Mean log10 quadgram probability. Higher (closer to zero) is more English.
 * Real English runs about -3.1; random letters about -6.5.
 */
export function quadgramScore(text) {
  const s = onlyLetters(text);
  if (s.length < 4) return -99;
  const { scores } = quadTable();
  let index = 0;
  for (let i = 0; i < 3; i++) index = index * 26 + (s.charCodeAt(i) - 65);
  let total = 0;
  const mask = 26 ** 3;
  for (let i = 3; i < s.length; i++) {
    index = (index % mask) * 26 + (s.charCodeAt(i) - 65);
    total += scores[index];
  }
  return total / (s.length - 3);
}

/**
 * Total (not mean) quadgram log-probability for letters already reduced to
 * 0-25 values. Solvers that evaluate hundreds of thousands of candidate keys
 * call this in their inner loop, where allocating a string per trial dominates
 * the cost.
 */
export function quadgramSum(values, length = values.length) {
  if (length < 4) return -99 * length;
  const { scores } = quadTable();
  let index = values[0] * 676 + values[1] * 26 + values[2];
  let total = 0;
  const mask = 17576;
  for (let i = 3; i < length; i++) {
    index = (index % mask) * 26 + values[i];
    total += scores[index];
  }
  return total;
}

/** Same idea at n=3 — cheaper, and more reliable on very short texts. */
export function trigramScore(text) {
  const s = onlyLetters(text);
  if (s.length < 3) return -99;
  const { scores } = triTable();
  let total = 0;
  for (let i = 0; i + 3 <= s.length; i++) {
    const index =
      (s.charCodeAt(i) - 65) * 676 + (s.charCodeAt(i + 1) - 65) * 26 + (s.charCodeAt(i + 2) - 65);
    total += scores[index];
  }
  return total / (s.length - 2);
}

/** Picks the n-gram model that suits the sample length. */
export const fitness = (text) => {
  const n = onlyLetters(text).length;
  return n >= 20 ? quadgramScore(text) : trigramScore(text);
};

export function bigramScore(text) {
  const s = onlyLetters(text);
  if (s.length < 2) return -99;
  let total = 0;
  for (let i = 0; i + 1 < s.length; i++) {
    total += BIGRAM_LOG[(s.charCodeAt(i) - 65) * 26 + (s.charCodeAt(i + 1) - 65)];
  }
  return total / (s.length - 1);
}

/** Letter counts, 26 slots. */
export function letterCounts(text) {
  const counts = new Array(26).fill(0);
  for (const ch of onlyLetters(text)) counts[ch.charCodeAt(0) - 65]++;
  return counts;
}

export function letterFrequencies(text) {
  const counts = letterCounts(text);
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  return counts.map((c, i) => ({
    letter: String.fromCharCode(65 + i),
    count: c,
    pct: (c / total) * 100,
    expected: LETTER_PCT[i],
  }));
}

/** Index of coincidence: probability two random letters of the text match. */
export function indexOfCoincidence(text) {
  const counts = letterCounts(text);
  const n = counts.reduce((a, b) => a + b, 0);
  if (n < 2) return 0;
  let sum = 0;
  for (const c of counts) sum += c * (c - 1);
  return sum / (n * (n - 1));
}

/** Chi-squared against English letter frequencies — lower is more English. */
export function chiSquared(text) {
  const counts = letterCounts(text);
  const n = counts.reduce((a, b) => a + b, 0);
  if (!n) return Infinity;
  let total = 0;
  for (let i = 0; i < 26; i++) {
    const expected = (LETTER_PCT[i] / 100) * n;
    total += ((counts[i] - expected) ** 2) / (expected || 1e-9);
  }
  return total;
}

/** Shannon entropy per character over the raw text (all symbols, not just A-Z). */
export function entropy(text) {
  if (!text) return 0;
  const freq = new Map();
  for (const ch of text) freq.set(ch, (freq.get(ch) || 0) + 1);
  let h = 0;
  for (const c of freq.values()) {
    const p = c / text.length;
    h -= p * Math.log2(p);
  }
  return h;
}

const WORD_SET = new Set(COMMON_WORDS);

/** Fraction of whitespace-separated tokens that are common English words. */
export function wordHitRate(text) {
  const words = (text || '').toUpperCase().match(/[A-Z']+/g);
  if (!words || !words.length) return 0;
  let hits = 0;
  for (const w of words) if (WORD_SET.has(w.replace(/'/g, ''))) hits++;
  return hits / words.length;
}

/**
 * Kasiski/Friedman-flavoured key-length estimate: average IC of each column
 * for every period, ranked. Used to seed the Vigenère solver.
 */
export function periodIC(text, maxPeriod = 20) {
  const s = onlyLetters(text);
  const out = [];
  for (let period = 1; period <= Math.min(maxPeriod, Math.floor(s.length / 2)); period++) {
    let sum = 0;
    for (let offset = 0; offset < period; offset++) {
      let column = '';
      for (let i = offset; i < s.length; i += period) column += s[i];
      sum += indexOfCoincidence(column);
    }
    out.push({ period, ic: sum / period });
  }
  return out;
}

/** Repeated-trigram spacings, the classical Kasiski examination. */
export function kasiskiSpacings(text, gramLength = 3) {
  const s = onlyLetters(text);
  const seen = new Map();
  const spacings = [];
  for (let i = 0; i + gramLength <= s.length; i++) {
    const g = s.slice(i, i + gramLength);
    if (seen.has(g)) spacings.push(i - seen.get(g));
    seen.set(g, i);
  }
  const factors = new Map();
  for (const d of spacings) {
    for (let f = 2; f <= Math.min(30, d); f++) {
      if (d % f === 0) factors.set(f, (factors.get(f) || 0) + 1);
    }
  }
  return [...factors.entries()]
    .map(([period, hits]) => ({ period, hits }))
    .sort((a, b) => b.hits - a.hits);
}

/** Best Caesar shift for a column of text, by chi-squared. */
export function bestShift(column) {
  let best = { shift: 0, chi: Infinity };
  for (let shift = 0; shift < 26; shift++) {
    const decoded = [...column].map((ch) => String.fromCharCode(65 + mod(ch.charCodeAt(0) - 65 - shift, 26))).join('');
    const chi = chiSquared(decoded);
    if (chi < best.chi) best = { shift, chi };
  }
  return best;
}

/**
 * A single 0-100 "does this read as English?" number, blending n-gram
 * fitness with dictionary hits. Used to rank cracking candidates in the UI.
 */
export function englishScore(text) {
  const letters = onlyLetters(text);
  if (letters.length < 4) return 0;
  const f = fitness(text);
  // Calibrated against this build's tables: random letters score about -8.8,
  // ordinary English about -4.1 (quadgrams) / -3.3 (trigrams).
  const floor = letters.length >= 20 ? -8.8 : -7.4;
  const ceiling = letters.length >= 20 ? -4.1 : -3.3;
  const ngramPart = Math.max(0, Math.min(1, (f - floor) / (ceiling - floor)));
  const wordPart = wordHitRate(text);
  const blended = text.includes(' ') ? ngramPart * 0.7 + wordPart * 0.3 : ngramPart;
  // Letters interleaved with digits or control bytes can score well on
  // n-grams alone — hex is the usual culprit — so discount a candidate whose
  // characters are not mostly alphabetic.
  const body = text.replace(/\s/g, '');
  const alphaRatio = body.length ? letters.length / body.length : 0;
  const penalty = alphaRatio >= 0.75 ? 1 : (alphaRatio / 0.75) ** 2;
  return Math.round(blended * penalty * 100);
}

/**
 * Structural fingerprint of a ciphertext — what the identifier reasons over.
 */
export function profile(text) {
  const raw = text || '';
  const letters = onlyLetters(raw);
  const digits = raw.replace(/[^0-9]/g, '');
  const counts = letterCounts(letters);
  const distinct = counts.filter(Boolean).length;
  return {
    length: raw.length,
    letters: letters.length,
    digits: digits.length,
    distinctLetters: distinct,
    ic: indexOfCoincidence(letters),
    chi: chiSquared(letters),
    entropy: entropy(raw),
    fitness: fitness(letters),
    english: englishScore(raw),
    hasLowercase: /[a-z]/.test(raw),
    hasSpaces: /\s/.test(raw.trim()),
    nonAlnum: (raw.match(/[^A-Za-z0-9\s]/g) || []).length,
    evenLetters: letters.length % 2 === 0,
    doubledPairs: countDoubledPairs(letters),
  };
}

function countDoubledPairs(letters) {
  let doubles = 0;
  for (let i = 0; i + 1 < letters.length; i += 2) if (letters[i] === letters[i + 1]) doubles++;
  return doubles;
}
