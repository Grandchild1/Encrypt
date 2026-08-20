/**
 * support.js — the small shared vocabulary every other module speaks.
 *
 * Alphabet handling is the fiddly part of a cipher toolkit: almost every
 * classical cipher operates on 26 bare letters, but users paste real text with
 * spaces, case and punctuation. The `mapLetters` helper here is the single
 * place that reconciles the two, so individual ciphers stay readable.
 */

export const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const DIGITS = '0123456789';

/** True modulo — JS `%` keeps the sign of the dividend, which breaks decoding. */
export const mod = (n, m) => ((n % m) + m) % m;

export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Extended Euclid, used for affine/Hill inverses. */
export function egcd(a, b) {
  if (b === 0) return [a, 1, 0];
  const [g, x, y] = egcd(b, mod(a, b));
  return [g, y, x - Math.floor(a / b) * y];
}

export const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, mod(a, b)));

/** Modular inverse of a mod m, or null when a and m are not coprime. */
export function modInverse(a, m) {
  const [g, x] = egcd(mod(a, m), m);
  return g !== 1 ? null : mod(x, m);
}

export const coprimes = (m) => {
  const out = [];
  for (let a = 1; a < m; a++) if (gcd(a, m) === 1) out.push(a);
  return out;
};

export const isLetter = (ch) => ch >= 'A' && ch <= 'Z';

/** Strip everything that is not a letter and upper-case the rest. */
export const onlyLetters = (text) => (text || '').toUpperCase().replace(/[^A-Z]/g, '');

export const onlyDigits = (text) => (text || '').replace(/[^0-9]/g, '');

/**
 * Applies `fn` to each letter of `text` while remembering where the
 * non-letters were.
 *
 * @param {string} text
 * @param {(index: number, letterIndex: number) => number} fn
 *        receives the 0-25 letter value and its position among letters only,
 *        and returns the replacement value.
 * @param {{preserveFormat?: boolean, preserveCase?: boolean}} opts
 *        preserveFormat keeps spacing/punctuation in place (default true);
 *        with it off the output is bare letters, the classical convention.
 */
export function mapLetters(text, fn, opts = {}) {
  // Dropping the formatting implies the classical convention of bare capitals,
  // unless the caller explicitly asks to keep case.
  const { preserveFormat = true, preserveCase = preserveFormat } = opts;
  let out = '';
  let li = 0;
  for (const raw of text || '') {
    const upper = raw.toUpperCase();
    if (upper >= 'A' && upper <= 'Z') {
      const value = fn(upper.charCodeAt(0) - 65, li);
      li++;
      const ch = ALPHABET[mod(value, 26)];
      out += preserveCase && raw !== upper ? ch.toLowerCase() : ch;
    } else if (preserveFormat) {
      out += raw;
    }
  }
  return out;
}

/** Splits a string into fixed-size groups, the usual way ciphertext is written. */
export function group(text, size = 5, sep = ' ') {
  if (!size || size < 1) return text;
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out.join(sep);
}

export const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

/** Deduplicated keyword alphabet: KEYWORD -> KEYWORDABCFGHIJ... */
export function keyedAlphabet(keyword, alphabet = ALPHABET) {
  const seen = new Set();
  let out = '';
  for (const ch of (keyword || '').toUpperCase()) {
    if (alphabet.includes(ch) && !seen.has(ch)) {
      seen.add(ch);
      out += ch;
    }
  }
  for (const ch of alphabet) if (!seen.has(ch)) out += ch;
  return out;
}

/**
 * Column order for keyword transpositions: the rank of each key letter,
 * ties broken left-to-right (the standard convention).
 */
export function keyOrder(key) {
  const chars = [...(key || '').toUpperCase().replace(/\s/g, '')];
  return chars
    .map((ch, i) => ({ ch, i }))
    .sort((a, b) => (a.ch < b.ch ? -1 : a.ch > b.ch ? 1 : a.i - b.i))
    .map((x) => x.i);
}

/** Numeric key from a keyword, 1-based ranks in original position order. */
export function keyRanks(key) {
  const order = keyOrder(key);
  const ranks = new Array(order.length);
  order.forEach((originalIndex, rank) => {
    ranks[originalIndex] = rank;
  });
  return ranks;
}

export const bytesToHex = (bytes) =>
  [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export function hexToBytes(hex) {
  const clean = (hex || '').replace(/[^0-9a-fA-F]/g, '');
  if (clean.length % 2) throw new Error('Hex input has an odd number of digits.');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}

export const textToBytes = (text) => new TextEncoder().encode(text);
export const bytesToText = (bytes) => new TextDecoder().decode(new Uint8Array(bytes));

export function bytesToBase64(bytes) {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function base64ToBytes(b64) {
  const binary = atob((b64 || '').replace(/\s/g, ''));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** mulberry32 — deterministic RNG so cracking runs can be reproduced. */
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(arr, rand = Math.random) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const titleCase = (s) =>
  (s || '').replace(/\w\S*/g, (t) => t[0].toUpperCase() + t.slice(1).toLowerCase());

/** Formats a number of milliseconds for the status bar. */
export const formatMs = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`);

export function timestamp(date = new Date()) {
  return date.toISOString().replace('T', ' ').slice(0, 19);
}
