/**
 * Attacks on ciphers with a repeating key.
 *
 * The shape is always the same: recover the period, split the ciphertext into
 * that many columns, and solve each column as a single-alphabet problem. What
 * changes between family members is only how a key letter combines with a
 * plaintext letter, so one driver covers Vigenère, Beaufort, the variant, and
 * Gronsfeld, with Porta handled by its own thirteen-row table.
 */
import { ALPHABET, mod, onlyLetters, rng } from '../support.js';
import {
  chiSquared,
  fitness,
  englishScore,
  indexOfCoincidence,
  periodIC,
  kasiskiSpacings,
  ENGLISH_IC,
  COMMON_WORDS,
} from '../analysis/index.js';
import { vigenere, beaufort, variantBeaufort, gronsfeld, porta, autokey, enigma } from '../ciphers/polyalphabetic.js';

const candidate = (cipherId, keys, plaintext, note) => ({
  cipherId,
  keys,
  plaintext,
  score: englishScore(plaintext),
  fitness: fitness(plaintext),
  note,
});

/** How each family recovers a plaintext letter given cipher and key values. */
const FAMILIES = {
  vigenere: { cipher: vigenere, decode: (c, k) => mod(c - k, 26), alphabet: 26 },
  beaufort: { cipher: beaufort, decode: (c, k) => mod(k - c, 26), alphabet: 26 },
  'variant-beaufort': { cipher: variantBeaufort, decode: (c, k) => mod(c + k, 26), alphabet: 26 },
  gronsfeld: { cipher: gronsfeld, decode: (c, k) => mod(c - k, 26), alphabet: 10 },
};

/** Ranks likely key lengths using both the index of coincidence and Kasiski. */
export function keyLengths(text, maxPeriod = 24) {
  const ics = periodIC(text, maxPeriod);
  const kasiski = new Map(kasiskiSpacings(text).map((k) => [k.period, k.hits]));
  const topHits = Math.max(1, ...kasiski.values());
  return ics
    .map(({ period, ic }) => ({
      period,
      ic,
      // Closeness to English IC, nudged by Kasiski agreement and a mild
      // penalty for long periods so multiples do not outrank the true length.
      rank: 1 - Math.abs(ic - ENGLISH_IC) / ENGLISH_IC + ((kasiski.get(period) || 0) / topHits) * 0.35 - period * 0.004,
    }))
    .sort((a, b) => b.rank - a.rank);
}

/** Solves one column as a shift problem, returning the best key value. */
function solveColumn(column, family) {
  let best = { value: 0, chi: Infinity };
  for (let value = 0; value < family.alphabet; value++) {
    let decoded = '';
    for (let i = 0; i < column.length; i++) {
      decoded += ALPHABET[family.decode(column.charCodeAt(i) - 65, value)];
    }
    const chi = chiSquared(decoded);
    if (chi < best.chi) best = { value, chi };
  }
  return best;
}

function keyForPeriod(letters, period, family) {
  const key = [];
  for (let offset = 0; offset < period; offset++) {
    let column = '';
    for (let i = offset; i < letters.length; i += period) column += letters[i];
    key.push(solveColumn(column, family).value);
  }
  return key;
}

/**
 * Cracks any of the repeating-key families.
 * @param {string} text ciphertext
 * @param {{family?: string, period?: number, maxPeriod?: number, onProgress?: Function}} options
 */
export function crackPeriodic(text, options = {}) {
  const { family: familyId = 'vigenere', period = 0, maxPeriod = 24, onProgress = null } = options;
  const family = FAMILIES[familyId];
  if (!family) throw new Error(`No periodic solver for ${familyId}.`);
  const letters = onlyLetters(text);
  if (letters.length < 20) return [];
  const periods = period ? [{ period }] : keyLengths(letters, maxPeriod).slice(0, 6);
  const out = [];
  periods.forEach(({ period: p }, i) => {
    if (p < 1 || p > letters.length) return;
    const values = keyForPeriod(letters, p, family);
    const key =
      familyId === 'gronsfeld' ? values.join('') : values.map((v) => ALPHABET[v]).join('');
    const plain = family.cipher.decode(text, { key }, {});
    out.push(candidate(familyId, { key }, plain, `period ${p}, key "${key}"`));
    onProgress?.((i + 1) / periods.length);
  });
  return dedupe(out).sort((a, b) => b.fitness - a.fitness);
}

/** Porta has thirteen alphabets and is reciprocal, so it needs its own column solve. */
export function crackPorta(text, options = {}) {
  const { maxPeriod = 24, onProgress = null } = options;
  const letters = onlyLetters(text);
  if (letters.length < 20) return [];
  const out = [];
  const periods = keyLengths(letters, maxPeriod).slice(0, 6);
  periods.forEach(({ period }, index) => {
    const key = [];
    for (let offset = 0; offset < period; offset++) {
      let column = '';
      for (let i = offset; i < letters.length; i += period) column += letters[i];
      let best = { letter: 'A', chi: Infinity };
      for (let k = 0; k < 26; k++) {
        const decoded = porta.decode(column, { key: ALPHABET[k] }, {});
        const chi = chiSquared(decoded);
        if (chi < best.chi) best = { letter: ALPHABET[k], chi };
      }
      key.push(best.letter);
    }
    const keyString = key.join('');
    const plain = porta.decode(text, { key: keyString }, {});
    out.push(candidate('porta', { key: keyString }, plain, `period ${period}, key "${keyString}"`));
    onProgress?.((index + 1) / periods.length);
  });
  return dedupe(out).sort((a, b) => b.fitness - a.fitness);
}

/** Straight dictionary attack — cheap, and it finds the memorable keys people pick. */
export function crackByDictionary(text, cipher, { limit = 8000, minLength = 3 } = {}) {
  const out = [];
  for (const word of COMMON_WORDS.slice(0, limit)) {
    if (word.length < minLength) continue;
    let plain;
    try {
      plain = cipher.decode(text, { key: word }, {});
    } catch {
      continue;
    }
    out.push({ word, plain, f: fitness(plain) });
  }
  return out
    .sort((a, b) => b.f - a.f)
    .slice(0, 5)
    .map(({ word, plain }) => candidate(cipher.id, { key: word }, plain, `dictionary key "${word}"`));
}

/**
 * Autokey: no repeating period to find, so the primer is optimised directly.
 * For each plausible primer length, each position is hill-climbed against the
 * full decode — a correct primer letter makes the plaintext spill forward.
 */
export function crackAutokey(text, options = {}) {
  const { maxPrimer = 8, restarts = 4, seed = 0xa07, onProgress = null } = options;
  const letters = onlyLetters(text);
  if (letters.length < 24) return [];
  const random = rng(seed);
  const out = [];
  for (let length = 1; length <= maxPrimer; length++) {
    let bestPrimer = null;
    let bestScore = -Infinity;
    for (let restart = 0; restart < restarts; restart++) {
      const primer =
        restart === 0
          ? new Array(length).fill('A')
          : Array.from({ length }, () => ALPHABET[Math.floor(random() * 26)]);
      let score = fitness(autokey.decode(letters, { key: primer.join(''), mode: 'plaintext' }, {}));
      // Coordinate ascent: fix every position in turn until a whole pass
      // changes nothing. A correct letter makes the plaintext spill forward,
      // so the score climbs monotonically as positions fall into place.
      for (let pass = 0; pass < 6; pass++) {
        let improved = false;
        for (let position = 0; position < length; position++) {
          const original = primer[position];
          let bestLetter = original;
          for (const letter of ALPHABET) {
            primer[position] = letter;
            const f = fitness(autokey.decode(letters, { key: primer.join(''), mode: 'plaintext' }, {}));
            if (f > score) {
              score = f;
              bestLetter = letter;
              improved = true;
            }
          }
          primer[position] = bestLetter;
        }
        if (!improved) break;
      }
      if (score > bestScore) {
        bestScore = score;
        bestPrimer = primer.join('');
      }
    }
    const plain = autokey.decode(text, { key: bestPrimer, mode: 'plaintext' }, {});
    out.push(candidate('autokey', { key: bestPrimer, mode: 'plaintext' }, plain, `primer "${bestPrimer}"`));
    onProgress?.(length / maxPrimer);
  }
  return dedupe(out).sort((a, b) => b.fitness - a.fitness).slice(0, 5);
}

/**
 * Enigma without a plugboard: exhaust rotor order and start positions, ranking
 * by index of coincidence, then refine the ring settings on the survivors.
 * This is the shape of the Polish attack — cheap statistics first, expensive
 * refinement only on the short list.
 */
export function crackEnigma(text, options = {}) {
  const { rotorSet = ['I', 'II', 'III', 'IV', 'V'], reflectors = ['B'], top = 8, onProgress = null } = options;
  const letters = onlyLetters(text);
  if (letters.length < 30) {
    return [];
  }
  const orders = [];
  for (const a of rotorSet) {
    for (const b of rotorSet) {
      for (const c of rotorSet) {
        if (a !== b && b !== c && a !== c) orders.push(`${a} ${b} ${c}`);
      }
    }
  }
  const shortlist = [];
  let done = 0;
  const totalWork = orders.length * reflectors.length;
  for (const reflector of reflectors) {
    for (const rotors of orders) {
      for (let l = 0; l < 26; l++) {
        for (let m = 0; m < 26; m++) {
          for (let r = 0; r < 26; r++) {
            const positions = ALPHABET[l] + ALPHABET[m] + ALPHABET[r];
            const keys = { rotors, reflector, rings: 'AAA', positions, plugboard: '' };
            const plain = enigma.decode(letters, keys, {});
            const ic = indexOfCoincidence(plain);
            if (ic > 0.055) shortlist.push({ keys, ic });
          }
        }
      }
      done++;
      onProgress?.(done / totalWork);
    }
  }
  // Refine: the middle and right ring settings shift the stepping, so sweep
  // the right-hand ring against each surviving position guess.
  const refined = [];
  for (const entry of shortlist.sort((a, b) => b.ic - a.ic).slice(0, top * 4)) {
    for (let ring = 0; ring < 26; ring++) {
      const positions =
        entry.keys.positions.slice(0, 2) + ALPHABET[mod(entry.keys.positions.charCodeAt(2) - 65 + ring, 26)];
      const keys = { ...entry.keys, rings: 'AA' + ALPHABET[ring], positions };
      const plain = enigma.decode(text, keys, {});
      refined.push(candidate('enigma', keys, plain, `${keys.rotors}, ring ${keys.rings}, start ${keys.positions}`));
    }
  }
  return refined.sort((a, b) => b.fitness - a.fitness).slice(0, top);
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((c) => {
    const id = c.plaintext.slice(0, 60);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
