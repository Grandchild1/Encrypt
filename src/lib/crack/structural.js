/**
 * Attacks that recover an arrangement rather than an alphabet: transpositions,
 * the Playfair square, Hill matrices, and byte-level XOR.
 *
 * Transposition keeps English letter frequencies intact, so chi-squared is
 * useless here — everything is scored on n-gram fitness, which cares about
 * order.
 */
import { ALPHABET, mod, modInverse, onlyLetters, rng, shuffled, hexToBytes, bytesToText, textToBytes } from '../support.js';
import { fitness, englishScore, quadgramSum, LETTER_PCT } from '../analysis/index.js';
import { railFence, scytale, caesarBox, reverse } from '../ciphers/transposition.js';
import { playfair } from '../ciphers/polygraphic.js';
import { polybiusSquare } from '../ciphers/classical.js';

const candidate = (cipherId, keys, plaintext, note) => ({
  cipherId,
  keys,
  plaintext,
  score: englishScore(plaintext),
  fitness: fitness(plaintext),
  note,
});

export function crackRailFence(text, { maxRails = 15 } = {}) {
  const letters = onlyLetters(text);
  const out = [];
  for (let rails = 2; rails <= Math.min(maxRails, Math.max(2, letters.length - 1)); rails++) {
    for (let offset = 0; offset < 2 * rails - 2; offset++) {
      const plain = railFence.decode(letters, { rails, offset }, {});
      const entry = candidate('rail-fence', { rails, offset }, plain, `${rails} rails, offset ${offset}`);
      // An offset decode is a rotation of the offset-0 one and scores almost
      // identically, so nudge ties toward the simpler key.
      entry.sortKey = entry.fitness - offset * 0.004;
      out.push(entry);
    }
  }
  return out.sort((a, b) => b.sortKey - a.sortKey).slice(0, 5);
}

export function crackScytale(text) {
  const letters = onlyLetters(text);
  const out = [];
  for (let diameter = 2; diameter <= Math.max(2, Math.floor(letters.length / 2)); diameter++) {
    const plain = scytale.decode(letters, { diameter }, {});
    out.push(candidate('scytale', { diameter }, plain, `diameter ${diameter}`));
  }
  out.push(candidate('caesar-box', {}, caesarBox.decode(letters, {}, {}), 'square box'));
  out.push(candidate('reverse', {}, reverse.decode(text, {}, {}), 'reversed'));
  return out.sort((a, b) => b.fitness - a.fitness).slice(0, 5);
}

/**
 * Columnar transposition: exhaustive for narrow grids, hill-climbed above that.
 * The solver works in column permutations and only converts to a keyword-shaped
 * key at the end, since any keyword with the same rank order is equivalent.
 */
export function crackColumnar(text, options = {}) {
  const { minWidth = 2, maxWidth = 9, restarts = 30, seed = 0xc01, onProgress = null } = options;
  const letters = onlyLetters(text);
  if (letters.length < 12) return [];
  const random = rng(seed);
  const out = [];
  for (let width = minWidth; width <= maxWidth; width++) {
    let best = null;
    if (width <= 7) {
      for (const permutation of permutations([...Array(width).keys()])) {
        const plain = decodeWithOrder(letters, permutation);
        const f = fitness(plain);
        if (!best || f > best.f) best = { order: permutation, plain, f };
      }
    } else {
      for (let restart = 0; restart < restarts; restart++) {
        let order = shuffled([...Array(width).keys()], random);
        let plain = decodeWithOrder(letters, order);
        let f = fitness(plain);
        let improved = true;
        while (improved) {
          improved = false;
          for (let i = 0; i < width; i++) {
            for (let j = i + 1; j < width; j++) {
              const trial = [...order];
              [trial[i], trial[j]] = [trial[j], trial[i]];
              const trialPlain = decodeWithOrder(letters, trial);
              const trialF = fitness(trialPlain);
              if (trialF > f) {
                order = trial;
                plain = trialPlain;
                f = trialF;
                improved = true;
              }
            }
          }
        }
        if (!best || f > best.f) best = { order, plain, f };
      }
    }
    if (best) {
      out.push(candidate('columnar', { key: orderToKey(best.order), pad: false }, best.plain, `width ${width}, order ${best.order.join('-')}`));
    }
    onProgress?.((width - minWidth + 1) / (maxWidth - minWidth + 1));
  }
  return out.sort((a, b) => b.fitness - a.fitness).slice(0, 5);
}

/** `order[rank] = columnIndex`, the same convention keyOrder() produces. */
function decodeWithOrder(letters, order) {
  const width = order.length;
  const lengths = new Array(width).fill(0);
  for (let i = 0; i < letters.length; i++) lengths[i % width]++;
  const columns = new Array(width);
  let pos = 0;
  for (const columnIndex of order) {
    columns[columnIndex] = letters.slice(pos, pos + lengths[columnIndex]);
    pos += lengths[columnIndex];
  }
  const rows = Math.ceil(letters.length / width);
  let out = '';
  for (let r = 0; r < rows; r++) for (let c = 0; c < width; c++) if (columns[c][r]) out += columns[c][r];
  return out;
}

/** Turns a column order back into a keyword whose letter ranks match it. */
function orderToKey(order) {
  const key = new Array(order.length);
  order.forEach((columnIndex, rank) => {
    key[columnIndex] = ALPHABET[rank];
  });
  return key.join('');
}

function* permutations(items) {
  if (items.length <= 1) {
    yield items;
    return;
  }
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const p of permutations(rest)) yield [items[i], ...p];
  }
}

/**
 * Playfair: anneal the 5x5 square. Moves are single-letter swaps plus
 * occasional row/column swaps, which is what lets a nearly-right square
 * escape the local optimum it would otherwise sit in.
 */
export function crackPlayfair(text, options = {}) {
  const { restarts = 3, seed = 0x71a, onProgress = null, startTemp = 20, endTemp = 0.5, perStep = 12000 } = options;
  const letters = onlyLetters(text).replace(/J/g, 'I');
  if (letters.length < 60) return [];
  const values = new Uint8Array(letters.length);
  for (let i = 0; i < letters.length; i++) values[i] = letters.charCodeAt(i) - 65;
  const random = rng(seed);
  const buffer = new Uint8Array(letters.length);

  const steps = Math.max(1, Math.round((startTemp - endTemp) / 0.5) + 1);
  let globalBest = null;
  for (let restart = 0; restart < restarts; restart++) {
    let square = shuffled(polybiusSquare('').split(''), random).join('');
    let current = scoreSquare(square, values, buffer);
    let bestSquare = square;
    let bestScore = current;
    for (let step = 0; step < steps; step++) {
      const temperature = startTemp - step * ((startTemp - endTemp) / Math.max(1, steps - 1));
      for (let i = 0; i < perStep; i++) {
        const trial = mutateSquare(square, random);
        const score = scoreSquare(trial, values, buffer);
        const delta = score - current;
        if (delta > 0 || random() < Math.exp(delta / temperature)) {
          square = trial;
          current = score;
          if (score > bestScore) {
            bestScore = score;
            bestSquare = trial;
          }
        }
      }
      onProgress?.((restart * steps + step + 1) / (restarts * steps));
    }
    if (!globalBest || bestScore > globalBest.score) globalBest = { square: bestSquare, score: bestScore };
  }
  const plain = playfairDecode(letters, globalBest.square);
  return [
    candidate(
      'playfair',
      { keyword: globalBest.square, omit: 'J', filler: 'X' },
      plain,
      `recovered square ${globalBest.square}`,
    ),
  ];
}

/** Decodes into a scratch buffer and scores it, with no string allocation. */
function scoreSquare(square, values, buffer) {
  const position = new Uint8Array(26);
  for (let i = 0; i < 25; i++) position[square.charCodeAt(i) - 65] = i;
  let n = 0;
  for (let i = 0; i + 1 < values.length; i += 2) {
    const ia = position[values[i]];
    const ib = position[values[i + 1]];
    const ra = (ia / 5) | 0;
    const ca = ia % 5;
    const rb = (ib / 5) | 0;
    const cb = ib % 5;
    let a;
    let b;
    if (ra === rb) {
      a = ra * 5 + (ca + 4) % 5;
      b = rb * 5 + (cb + 4) % 5;
    } else if (ca === cb) {
      a = ((ra + 4) % 5) * 5 + ca;
      b = ((rb + 4) % 5) * 5 + cb;
    } else {
      a = ra * 5 + cb;
      b = rb * 5 + ca;
    }
    buffer[n++] = square.charCodeAt(a) - 65;
    buffer[n++] = square.charCodeAt(b) - 65;
  }
  return quadgramSum(buffer, n);
}

/** Swap two letters, or two whole rows or columns — the bigger moves let a
 * nearly-right square escape the local optimum a letter swap cannot. */
function mutateSquare(square, random) {
  const roll = random();
  const chars = square.split('');
  if (roll < 0.8) {
    const a = Math.floor(random() * 25);
    const b = Math.floor(random() * 25);
    [chars[a], chars[b]] = [chars[b], chars[a]];
  } else if (roll < 0.9) {
    const r1 = Math.floor(random() * 5);
    const r2 = Math.floor(random() * 5);
    for (let c = 0; c < 5; c++) [chars[r1 * 5 + c], chars[r2 * 5 + c]] = [chars[r2 * 5 + c], chars[r1 * 5 + c]];
  } else {
    const c1 = Math.floor(random() * 5);
    const c2 = Math.floor(random() * 5);
    for (let r = 0; r < 5; r++) [chars[r * 5 + c1], chars[r * 5 + c2]] = [chars[r * 5 + c2], chars[r * 5 + c1]];
  }
  return chars.join('');
}

/** Decode against a literal square — the solver's key is the square itself. */
function playfairDecode(letters, square) {
  let out = '';
  for (let i = 0; i + 1 < letters.length; i += 2) {
    const ia = square.indexOf(letters[i]);
    const ib = square.indexOf(letters[i + 1]);
    if (ia < 0 || ib < 0) continue;
    const [ra, ca] = [Math.floor(ia / 5), ia % 5];
    const [rb, cb] = [Math.floor(ib / 5), ib % 5];
    if (ra === rb) out += square[ra * 5 + mod(ca - 1, 5)] + square[rb * 5 + mod(cb - 1, 5)];
    else if (ca === cb) out += square[mod(ra - 1, 5) * 5 + ca] + square[mod(rb - 1, 5) * 5 + cb];
    else out += square[ra * 5 + cb] + square[rb * 5 + ca];
  }
  return out;
}

/** Hill 2x2: every invertible matrix mod 26 is only 157,248 candidates. */
export function crackHill2(text, { onProgress = null, top = 5 } = {}) {
  const letters = onlyLetters(text);
  if (letters.length < 20 || letters.length % 2) return [];
  const values = [...letters].map((ch) => ch.charCodeAt(0) - 65);
  const out = [];
  for (let a = 0; a < 26; a++) {
    for (let b = 0; b < 26; b++) {
      for (let c = 0; c < 26; c++) {
        for (let d = 0; d < 26; d++) {
          if (modInverse(mod(a * d - b * c, 26), 26) === null) continue;
          let plain = '';
          for (let i = 0; i < values.length; i += 2) {
            plain += ALPHABET[mod(a * values[i] + b * values[i + 1], 26)];
            plain += ALPHABET[mod(c * values[i] + d * values[i + 1], 26)];
          }
          const f = fitness(plain);
          if (f > -4.6) out.push({ matrix: [a, b, c, d], plain, f });
        }
      }
    }
    onProgress?.((a + 1) / 26);
  }
  return out
    .sort((x, y) => y.f - x.f)
    .slice(0, top)
    .map(({ matrix, plain }) =>
      // The search recovers the *decryption* matrix; report its inverse as the key.
      candidate('hill', { matrix: invert2(matrix).join(' '), pad: 'X' }, plain, `decrypt matrix ${matrix.join(' ')}`),
    );
}

function invert2([a, b, c, d]) {
  const det = mod(a * d - b * c, 26);
  const inv = modInverse(det, 26);
  return [mod(d * inv, 26), mod(-b * inv, 26), mod(-c * inv, 26), mod(a * inv, 26)];
}

/* ------------------------------ XOR ------------------------------------- */
const hamming = (a, b) => {
  let bits = 0;
  for (let i = 0; i < a.length; i++) {
    let v = a[i] ^ b[i];
    while (v) {
      bits += v & 1;
      v >>= 1;
    }
  }
  return bits;
};

/**
 * Log-likelihood that a byte string is English prose.
 *
 * The naive version of this (letter chi-squared over printable bytes) is
 * fooled by keys differing from the true one by 0x20: those flip case and turn
 * spaces into control bytes while leaving the letter histogram intact. Scoring
 * every byte class explicitly — space included — removes the ambiguity.
 */
const ASCII_MODELS = [buildAsciiModel(false), buildAsciiModel(true)];

function buildAsciiModel(upperCase) {
  const p = new Float64Array(256).fill(1e-7);
  p[32] = 0.17;                     // space carries most of the signal
  for (let i = 0; i < 26; i++) {
    const share = (LETTER_PCT[i] / 100) * 0.72;
    p[97 + i] = share * (upperCase ? 0.06 : 0.94);
    p[65 + i] = share * (upperCase ? 0.94 : 0.06);
  }
  for (const ch of ".,'\"-!?;:()") p[ch.charCodeAt(0)] = 0.004;
  for (let d = 48; d <= 57; d++) p[d] = 0.002;
  p[10] = 0.01;
  p[13] = 0.002;
  p[9] = 0.001;
  const log = new Float64Array(256);
  for (let i = 0; i < 256; i++) log[i] = Math.log(p[i]);
  return log;
}

/**
 * Mean log-likelihood that a byte string is English prose, under either the
 * mixed-case or the all-caps model. Two models are needed because a key byte
 * differing from the true one by 0x20 flips case and turns spaces into control
 * bytes, and a single model happily accepts the wrong one of that pair.
 */
function byteScore(bytes, model = ASCII_MODELS[0]) {
  if (!bytes.length) return -Infinity;
  let total = 0;
  for (const b of bytes) total += model[b];
  return total / bytes.length;
}

export function crackXor(text, options = {}) {
  const { input = 'auto', maxKeySize = 24, onProgress = null } = options;
  const data = parseBytes(text, input);
  if (!data.length) return [];
  const results = [];

  // Rank key sizes once — the Hamming test does not care about letter case.
  const sizes = [];
  for (let size = 2; size <= Math.min(maxKeySize, Math.floor(data.length / 4)); size++) {
    let distance = 0;
    let samples = 0;
    for (let i = 0; i + 2 * size <= data.length && samples < 8; i += size, samples++) {
      distance += hamming(data.slice(i, i + size), data.slice(i + size, i + 2 * size)) / size;
    }
    if (samples) sizes.push({ size, distance: distance / samples });
  }
  sizes.sort((a, b) => a.distance - b.distance);
  const shortlist = sizes.slice(0, 4);

  ASCII_MODELS.forEach((model, modelIndex) => {
    // Single byte first — cheap, and very common in puzzles.
    let bestSingle = null;
    for (let k = 0; k < 256; k++) {
      const s = byteScore(data.map((b) => b ^ k), model);
      if (!bestSingle || s > bestSingle.s) bestSingle = { k, s };
    }
    if (bestSingle) {
      results.push(
        candidate(
          'xor',
          { key: bestSingle.k.toString(16).padStart(2, '0'), keyHex: true, output: 'hex' },
          bytesToText(data.map((b) => b ^ bestSingle.k)),
          `single byte 0x${bestSingle.k.toString(16).padStart(2, '0')}`,
        ),
      );
    }

    // Repeating key: solve each key byte as its own single-byte problem.
    shortlist.forEach(({ size }, index) => {
      const key = new Uint8Array(size);
      for (let offset = 0; offset < size; offset++) {
        const column = data.filter((_, i) => i % size === offset);
        let best = null;
        for (let k = 0; k < 256; k++) {
          const s = byteScore(column.map((b) => b ^ k), model);
          if (!best || s > best.s) best = { k, s };
        }
        key[offset] = best.k;
      }
      const plain = data.map((b, i) => b ^ key[i % size]);
      const keyText = [...key].every((b) => b >= 32 && b < 127) ? bytesToText(key) : null;
      results.push(
        candidate(
          'xor',
          keyText
            ? { key: keyText, keyHex: false, output: 'hex' }
            : { key: [...key].map((b) => b.toString(16).padStart(2, '0')).join(''), keyHex: true, output: 'hex' },
          bytesToText(plain),
          `repeating key, ${size} bytes${keyText ? ` ("${keyText}")` : ''}`,
        ),
      );
      onProgress?.((modelIndex * shortlist.length + index + 1) / (ASCII_MODELS.length * shortlist.length));
    });
  });

  return dedupeByPlaintext(results)
    .sort((a, b) => b.score - a.score || b.fitness - a.fitness)
    .slice(0, 5);
}

function dedupeByPlaintext(list) {
  const seen = new Set();
  return list.filter((c) => {
    const id = c.plaintext.slice(0, 40);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Accepts hex, Base64 or raw text and returns bytes. */
function parseBytes(text, mode) {
  const trimmed = (text || '').trim();
  const tryHex = () => hexToBytes(trimmed);
  const tryBase64 = () => {
    const binary = atob(trimmed.replace(/\s/g, ''));
    return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  };
  if (mode === 'hex') return [...tryHex()];
  if (mode === 'base64') return [...tryBase64()];
  if (mode === 'text') return [...textToBytes(trimmed)];
  if (/^[0-9a-fA-F\s]+$/.test(trimmed) && trimmed.replace(/\s/g, '').length % 2 === 0) {
    try {
      return [...tryHex()];
    } catch {
      /* fall through */
    }
  }
  if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed) && trimmed.replace(/\s/g, '').length % 4 === 0) {
    try {
      return [...tryBase64()];
    } catch {
      /* fall through */
    }
  }
  return [...textToBytes(trimmed)];
}
