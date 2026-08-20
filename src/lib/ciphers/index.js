/**
 * The shelf: every built-in cipher, plus whatever the user has forged in the
 * Forge. Panels talk to this module rather than to the individual families.
 */
import classical from './classical.js';
import polyalphabetic from './polyalphabetic.js';
import polygraphic from './polygraphic.js';
import transposition from './transposition.js';
import encodings from './encodings.js';
import modern from './modern.js';

export const BUILT_IN = [
  ...classical,
  ...polyalphabetic,
  ...polygraphic,
  ...transposition,
  ...encodings,
  ...modern,
];

export const CATEGORIES = [
  'Substitution',
  'Polyalphabetic',
  'Polygraphic',
  'Fractionating',
  'Transposition',
  'Machine',
  'Stream',
  'Modern',
  'Encoding',
  'Steganographic',
  'Custom',
];

export const STRENGTHS = {
  broken: { label: 'Broken', note: 'Falls to a laptop in milliseconds.' },
  weak: { label: 'Weak', note: 'Breaks with statistics and a little patience.' },
  moderate: { label: 'Moderate', note: 'Needs real analysis or lots of ciphertext.' },
  strong: { label: 'Strong', note: 'No practical attack known — when used correctly.' },
};

/** Custom ciphers are injected at runtime by the Forge. */
let customCiphers = [];

export function setCustomCiphers(list) {
  customCiphers = list || [];
}

export const allCiphers = () => [...BUILT_IN, ...customCiphers];

export const findCipher = (id) => allCiphers().find((c) => c.id === id) || null;

/** Default key values for a cipher, ready to drop into component state. */
export function defaultKeys(cipher) {
  const out = {};
  for (const key of cipher?.keys || []) out[key.name] = key.default;
  return out;
}

/** Normalises whatever the UI holds into what the cipher functions expect. */
function coerce(cipher, keys) {
  const out = { ...keys };
  for (const spec of cipher?.keys || []) {
    const value = out[spec.name];
    if (value === undefined || value === '') {
      if (spec.type === 'toggle') out[spec.name] = Boolean(spec.default);
      else if (value === undefined) out[spec.name] = spec.default;
    }
    if (spec.type === 'number') out[spec.name] = Number(out[spec.name] ?? spec.default ?? 0);
  }
  return out;
}

/**
 * Runs a cipher. Always returns a promise, because a handful of ciphers
 * (AES-GCM, SHA-256) are genuinely asynchronous and the callers should not
 * have to care which is which.
 */
export async function run(cipher, direction, text, keys, options = {}) {
  if (!cipher) throw new Error('No cipher selected.');
  const resolved = coerce(cipher, keys);
  const problem = cipher.validate?.(resolved);
  if (problem) throw new Error(problem);
  const fn = direction === 'decode' ? cipher.decode : cipher.encode;
  if (!fn) throw new Error(`${cipher.name} cannot ${direction}.`);
  return await fn(text ?? '', resolved, options);
}

/** Groups ciphers for the library sidebar. */
export function byCategory(list = allCiphers()) {
  const groups = new Map();
  for (const cipher of list) {
    const key = cipher.category || 'Other';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(cipher);
  }
  return [...groups.entries()]
    .sort((a, b) => CATEGORIES.indexOf(a[0]) - CATEGORIES.indexOf(b[0]))
    .map(([category, ciphers]) => ({ category, ciphers: ciphers.sort((a, b) => a.name.localeCompare(b.name)) }));
}

/** Free-text search across names, aliases, category and description. */
export function search(query, list = allCiphers()) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter((c) =>
    [c.name, c.id, c.category, c.era, c.inventor, c.summary, ...(c.aka || [])]
      .filter(Boolean)
      .some((field) => String(field).toLowerCase().includes(q)),
  );
}
