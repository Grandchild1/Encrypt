/**
 * Attacks on monoalphabetic ciphers.
 *
 * The small key spaces (Caesar, affine, Atbash) are simply exhausted. The
 * general substitution cipher has 26! keys, so it gets simulated annealing:
 * start from a frequency-matched guess, swap two letters at a time, and keep
 * changes that improve quadgram fitness — with a temperature that occasionally
 * accepts a worse key to escape local optima.
 */
import { ALPHABET, onlyLetters, rng, shuffled } from '../support.js';
import { chiSquared, fitness, englishScore, letterCounts, LETTER_PCT, COMMON_WORDS } from '../analysis/index.js';
import { caesar, affine, atbash, keywordSub, simpleSub } from '../ciphers/classical.js';

const candidate = (cipherId, keys, plaintext, note) => ({
  cipherId,
  keys,
  plaintext,
  score: englishScore(plaintext),
  fitness: fitness(plaintext),
  note,
});

export function crackCaesar(text) {
  const out = [];
  for (let shift = 0; shift < 26; shift++) {
    const plain = caesar.decode(text, { shift }, {});
    out.push(candidate('caesar', { shift }, plain, `shift ${shift}, chi² ${chiSquared(plain).toFixed(1)}`));
  }
  return out.sort((a, b) => b.fitness - a.fitness);
}

export function crackAtbash(text) {
  const plain = atbash.decode(text, {}, {});
  return [candidate('atbash', {}, plain, 'mirrored alphabet')];
}

export function crackAffine(text) {
  const out = [];
  for (const a of [1, 3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25]) {
    for (let b = 0; b < 26; b++) {
      const plain = affine.decode(text, { a, b }, {});
      out.push(candidate('affine', { a, b }, plain, `a=${a}, b=${b}`));
    }
  }
  return out.sort((a, b) => b.fitness - a.fitness).slice(0, 10);
}

/** Tries every common English word as a keyword-substitution key. */
export function crackKeyword(text, { limit = 4000 } = {}) {
  const out = [];
  for (const word of COMMON_WORDS.slice(0, limit)) {
    if (word.length < 3) continue;
    const plain = keywordSub.decode(text, { keyword: word }, {});
    const f = fitness(plain);
    out.push({ word, plain, f });
  }
  return out
    .sort((a, b) => b.f - a.f)
    .slice(0, 5)
    .map(({ word, plain }) => candidate('keyword', { keyword: word }, plain, `keyword "${word}"`));
}

/**
 * Simulated annealing over the 26! substitution key space.
 * `onProgress` receives 0..1 so the UI can show the run advancing.
 */
export function crackSubstitution(text, options = {}) {
  const {
    restarts = 12,
    iterations = 12000,
    seed = 0x5eed,
    onProgress = null,
    hint = null,
  } = options;
  const cipher = onlyLetters(text);
  if (cipher.length < 20) {
    return [candidate('substitution', { alphabet: ALPHABET }, text, 'too short for statistical attack')];
  }
  const random = rng(seed);
  const cipherValues = new Uint8Array(cipher.length);
  for (let i = 0; i < cipher.length; i++) cipherValues[i] = cipher.charCodeAt(i) - 65;

  let globalBest = null;
  for (let restart = 0; restart < restarts; restart++) {
    // Seed the first restart with the frequency-matched key, others randomly.
    let key = restart === 0 ? frequencyKey(cipher) : shuffled(ALPHABET.split(''), random);
    if (restart === 1 && hint) key = [...hint];
    let best = scoreKey(key, cipherValues);
    let bestKey = [...key];
    let temperature = 12;
    for (let i = 0; i < iterations; i++) {
      const a = Math.floor(random() * 26);
      const b = Math.floor(random() * 26);
      if (a === b) continue;
      [key[a], key[b]] = [key[b], key[a]];
      const trial = scoreKey(key, cipherValues);
      const delta = trial - best;
      if (delta > 0 || random() < Math.exp((delta * cipher.length) / temperature)) {
        best = trial;
        if (trial > scoreKeyCache(bestKey, cipherValues)) bestKey = [...key];
      } else {
        [key[a], key[b]] = [key[b], key[a]];
      }
      temperature = Math.max(0.2, temperature * 0.9997);
    }
    const finalScore = scoreKey(bestKey, cipherValues);
    if (!globalBest || finalScore > globalBest.score) {
      globalBest = { key: bestKey, score: finalScore };
    }
    onProgress?.((restart + 1) / restarts);
  }

  // The solver's key maps ciphertext -> plaintext; the cipher definition wants
  // the inverse (plaintext -> ciphertext alphabet).
  const decodeKey = globalBest.key.join('');
  const encodeAlphabet = new Array(26);
  for (let i = 0; i < 26; i++) encodeAlphabet[decodeKey.charCodeAt(i) - 65] = ALPHABET[i];
  const plain = simpleSub.decode(text, { alphabet: encodeAlphabet.join('') }, {});
  return [
    candidate(
      'substitution',
      { alphabet: encodeAlphabet.join('') },
      plain,
      `annealed over ${options.restarts ?? 12} restarts`,
    ),
  ];
}

const scoreCache = new Map();
function scoreKeyCache(key, values) {
  const id = key.join('');
  if (!scoreCache.has(id)) scoreCache.set(id, scoreKey(key, values));
  if (scoreCache.size > 4096) scoreCache.clear();
  return scoreCache.get(id);
}

/** Applies a decode key to the ciphertext values and scores the result. */
function scoreKey(key, values) {
  let plain = '';
  for (let i = 0; i < values.length; i++) plain += key[values[i]];
  return fitness(plain);
}

/** Maps the most frequent ciphertext letters onto the most frequent English ones. */
function frequencyKey(cipher) {
  const counts = letterCounts(cipher);
  const cipherOrder = counts
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c - a.c)
    .map((x) => x.i);
  const englishOrder = LETTER_PCT.map((p, i) => ({ p, i }))
    .sort((a, b) => b.p - a.p)
    .map((x) => ALPHABET[x.i]);
  const key = new Array(26).fill('A');
  cipherOrder.forEach((cipherLetter, rank) => {
    key[cipherLetter] = englishOrder[rank];
  });
  return key;
}
