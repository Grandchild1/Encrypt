/**
 * The cracking desk: one registry that maps a cipher to the attack that
 * breaks it, plus `autoCrack`, which identifies first and then runs the
 * attacks worth running in the order worth running them.
 */
import { findCipher, run as runCipher } from '../ciphers/index.js';
import { englishScore, fitness, profile } from '../analysis/index.js';
import { identify } from './identify.js';
import {
  crackCaesar,
  crackAtbash,
  crackAffine,
  crackKeyword,
  crackSubstitution,
} from './classical.js';
import { crackPeriodic, crackPorta, crackAutokey, crackEnigma, crackByDictionary, keyLengths } from './periodic.js';
import {
  crackRailFence,
  crackScytale,
  crackColumnar,
  crackPlayfair,
  crackHill2,
  crackXor,
} from './structural.js';
import { vigenere } from '../ciphers/polyalphabetic.js';

export { identify, keyLengths };

/**
 * cost is a rough guide for the UI and for autoCrack's ordering:
 * 1 = instant, 2 = a moment, 3 = seconds of real work.
 */
export const SOLVERS = {
  caesar: { label: 'Exhaust all 25 shifts', cost: 1, run: (t) => crackCaesar(t) },
  rot13: { label: 'Fixed shift of 13', cost: 1, run: (t) => crackCaesar(t).filter((c) => c.keys.shift === 13) },
  atbash: { label: 'Mirror the alphabet', cost: 1, run: (t) => crackAtbash(t) },
  affine: { label: 'Exhaust all 312 keys', cost: 1, run: (t) => crackAffine(t) },
  keyword: { label: 'Dictionary of keywords', cost: 2, run: (t) => crackKeyword(t) },
  substitution: {
    label: 'Simulated annealing on quadgrams',
    cost: 3,
    run: (t, o, p) => crackSubstitution(t, { ...o, onProgress: p }),
  },
  vigenere: {
    label: 'Kasiski period, then chi² per column',
    cost: 2,
    run: (t, o, p) => [
      ...crackPeriodic(t, { ...o, family: 'vigenere', onProgress: p }),
      ...crackByDictionary(t, vigenere),
    ],
  },
  beaufort: { label: 'Period search, reciprocal table', cost: 2, run: (t, o, p) => crackPeriodic(t, { ...o, family: 'beaufort', onProgress: p }) },
  'variant-beaufort': { label: 'Period search, swapped operations', cost: 2, run: (t, o, p) => crackPeriodic(t, { ...o, family: 'variant-beaufort', onProgress: p }) },
  gronsfeld: { label: 'Period search over digit keys', cost: 2, run: (t, o, p) => crackPeriodic(t, { ...o, family: 'gronsfeld', onProgress: p }) },
  porta: { label: 'Period search over 13 alphabets', cost: 2, run: (t, o, p) => crackPorta(t, { ...o, onProgress: p }) },
  autokey: { label: 'Hill-climb the primer', cost: 3, run: (t, o, p) => crackAutokey(t, { ...o, onProgress: p }) },
  // Cost 4 means "only when the user asks": the rotor sweep is a million
  // trial decryptions and would swamp an automatic run.
  enigma: { label: 'Rotor and position sweep (no plugboard)', cost: 4, run: (t, o, p) => crackEnigma(t, { ...o, onProgress: p }) },
  'rail-fence': { label: 'Exhaust rails and offsets', cost: 1, run: (t) => crackRailFence(t) },
  scytale: { label: 'Exhaust diameters', cost: 1, run: (t) => crackScytale(t) },
  'caesar-box': { label: 'Exhaust diameters', cost: 1, run: (t) => crackScytale(t) },
  reverse: { label: 'Exhaust diameters', cost: 1, run: (t) => crackScytale(t) },
  columnar: { label: 'Anagram the columns', cost: 3, run: (t, o, p) => crackColumnar(t, { ...o, onProgress: p }) },
  'double-columnar': { label: 'Single-pass column anagram (partial)', cost: 3, run: (t, o, p) => crackColumnar(t, { ...o, onProgress: p }) },
  playfair: { label: 'Anneal the 5x5 square', cost: 3, run: (t, o, p) => crackPlayfair(t, { ...o, onProgress: p }) },
  hill: { label: 'Exhaust invertible 2x2 matrices', cost: 3, run: (t, o, p) => crackHill2(t, { ...o, onProgress: p }) },
  xor: { label: 'Hamming key-size search, then per-byte frequency', cost: 2, run: (t, o, p) => crackXor(t, { ...o, onProgress: p }) },
};

/**
 * The order the fallback sweep works through when identification comes up
 * empty: cheapest and most common first.
 */
export const FALLBACK_ORDER = [
  'caesar',
  'atbash',
  'affine',
  'rail-fence',
  'scytale',
  'vigenere',
  'beaufort',
  'variant-beaufort',
  'gronsfeld',
  'porta',
  'keyword',
  'xor',
  'autokey',
  'columnar',
  'substitution',
];

/** Encodings need no attack — decoding them with default settings is the attack. */
export const DECODERS = [
  'base64',
  'base32',
  'base85',
  'hex',
  'binary',
  'octal',
  'decimal',
  'morse',
  'a1z26',
  'baconian',
  'braille',
  'nato',
  'tap-code',
  'url',
  'rot47',
  'polybius',
  'adfgx',
  'adfgvx',
  'straddling',
];

/** Ciphers with no practical attack — say so plainly rather than pretending. */
export const UNBREAKABLE = {
  'one-time-pad': 'A correctly used one-time pad has no solution: every plaintext of the right length is equally possible. Recover the pad, or nothing.',
  'aes-gcm': 'AES-256-GCM has no known practical attack. Without the passphrase there is nothing to run.',
  chacha20: 'ChaCha20 has no known practical attack. Recovering the key means guessing the passphrase.',
  sha256: 'A hash is one-way. The only attack is guessing inputs and comparing digests.',
  rc4: 'RC4 is broken in the academic sense — biased keystream bytes — but that attack needs millions of ciphertexts under the same key, not one message.',
  chaocipher: 'Chaocipher permutes both alphabets after every letter. No general solution is published; recovering the starting alphabets needs a crib and hand analysis.',
  solitaire: 'Solitaire has a known keystream bias, but no practical key-recovery attack from a single short message.',
};

const decodeAttempt = async (cipherId, text) => {
  const cipher = findCipher(cipherId);
  if (!cipher) return null;
  const keys = {};
  for (const spec of cipher.keys || []) keys[spec.name] = spec.default;
  try {
    const plaintext = await runCipher(cipher, 'decode', text, keys, {});
    if (!plaintext || !plaintext.trim()) return null;
    return {
      cipherId,
      keys,
      plaintext,
      score: englishScore(plaintext),
      fitness: fitness(plaintext),
      note: `decoded as ${cipher.name}`,
    };
  } catch {
    return null;
  }
};

/**
 * Runs one named attack.
 * @param {string} cipherId
 * @param {string} text
 * @param {object} options passed through to the solver
 * @param {(fraction:number)=>void} [onProgress]
 */
export async function crack(cipherId, text, options = {}, onProgress = null) {
  if (UNBREAKABLE[cipherId]) {
    return { candidates: [], message: UNBREAKABLE[cipherId] };
  }
  const solver = SOLVERS[cipherId];
  if (solver) {
    const candidates = await solver.run(text, options, onProgress);
    return { candidates: (candidates || []).filter(Boolean) };
  }
  if (DECODERS.includes(cipherId)) {
    const attempt = await decodeAttempt(cipherId, text);
    return {
      candidates: attempt ? [attempt] : [],
      message: attempt ? undefined : 'That decoder did not produce anything readable from this input.',
    };
  }
  const cipher = findCipher(cipherId);
  return {
    candidates: [],
    message: cipher
      ? `No automated attack is wired up for ${cipher.name}. Use the Workbench with a candidate key, or attack a component of it.`
      : 'Unknown cipher.',
  };
}

/**
 * Identify, then run the attacks the identification suggests, cheapest first,
 * stopping early once something clearly reads as English.
 */
export async function autoCrack(text, options = {}) {
  const { onProgress = null, onCandidate = null, stopScore = 92, maxAttacks = 8 } = options;
  const guesses = identify(text);
  const results = [];
  const notes = [];

  // Peel off encodings first: if the text is Base64, everything downstream
  // should be looking at what is inside it, not at the wrapper.
  for (const g of guesses.filter((x) => DECODERS.includes(x.cipherId)).slice(0, 3)) {
    const attempt = await decodeAttempt(g.cipherId, text);
    if (attempt && attempt.score > 40) {
      results.push({ ...attempt, note: `${attempt.note} (${g.reason})` });
      onCandidate?.(attempt);
    }
  }

  const attackable = guesses
    .filter((g) => SOLVERS[g.cipherId] && SOLVERS[g.cipherId].cost <= 3)
    .slice(0, maxAttacks);
  // Cheapest first, then by confidence: an exhaustive Caesar sweep costs
  // nothing and names the cipher exactly, where the annealer would find the
  // same plaintext but report it as a generic substitution.
  const ordered = [...attackable].sort(
    (a, b) => SOLVERS[a.cipherId].cost - SOLVERS[b.cipherId].cost || b.confidence - a.confidence,
  );

  for (let i = 0; i < ordered.length; i++) {
    const { cipherId, reason } = ordered[i];
    onProgress?.({ stage: cipherId, fraction: i / ordered.length, label: SOLVERS[cipherId].label });
    try {
      const found = await SOLVERS[cipherId].run(text, options, (f) =>
        onProgress?.({ stage: cipherId, fraction: (i + f) / ordered.length, label: SOLVERS[cipherId].label }),
      );
      for (const c of found || []) {
        const entry = { ...c, note: `${c.note} — ${reason}` };
        results.push(entry);
        onCandidate?.(entry);
      }
      if (results.some((r) => r.score >= stopScore)) break;
    } catch (err) {
      notes.push(`${cipherId}: ${err.message}`);
    }
  }

  // Nothing convincing yet? The identification was a guess, not a verdict, so
  // widen the net over the cheap solvers it did not suggest before giving up.
  const bestSoFar = () => Math.max(0, ...results.map((r) => r.score));
  if (bestSoFar() < stopScore - 20) {
    const tried = new Set(ordered.map((g) => g.cipherId));
    const fallback = FALLBACK_ORDER.filter((id) => !tried.has(id));
    for (let i = 0; i < fallback.length; i++) {
      const cipherId = fallback[i];
      onProgress?.({ stage: cipherId, fraction: i / fallback.length, label: `sweep: ${SOLVERS[cipherId].label}` });
      try {
        const found = await SOLVERS[cipherId].run(text, options, null);
        for (const c of found || []) {
          const entry = { ...c, note: `${c.note} — found by the fallback sweep` };
          results.push(entry);
          onCandidate?.(entry);
        }
      } catch (err) {
        notes.push(`${cipherId}: ${err.message}`);
      }
      if (bestSoFar() >= stopScore) break;
    }
  }

  onProgress?.({ stage: 'done', fraction: 1 });
  const best = results.sort((a, b) => b.score - a.score || b.fitness - a.fitness);
  const unbreakable = guesses.find((g) => UNBREAKABLE[g.cipherId]);
  return {
    guesses,
    candidates: dedupe(best).slice(0, 12),
    notes,
    message:
      best[0]?.score >= 60
        ? undefined
        : unbreakable
          ? UNBREAKABLE[unbreakable.cipherId]
          : 'Nothing came out readable. Try a longer sample, or attack a specific cipher from the list.',
  };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((c) => {
    const id = `${c.cipherId}:${c.plaintext.slice(0, 48)}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export { profile };
