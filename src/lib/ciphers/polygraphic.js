/**
 * Polygraphic ciphers encipher groups of letters at a time, which smears
 * single-letter frequencies and defeats the simplest attacks. Playfair works
 * on pairs by geometry; Hill works on n-tuples by linear algebra.
 */
import { ALPHABET, mod, modInverse, onlyLetters } from '../support.js';
import { polybiusSquare } from './classical.js';

function playfairSquare(keyword, omit = 'J') {
  return polybiusSquare(keyword, 5, omit);
}

/** Splits text into digraphs, inserting a filler between doubles. */
function digraphs(letters, filler = 'X', pad = 'X') {
  const out = [];
  let i = 0;
  while (i < letters.length) {
    const a = letters[i];
    let b = letters[i + 1];
    if (!b) {
      out.push(a + (a === pad ? 'Z' : pad));
      i += 1;
    } else if (a === b) {
      out.push(a + (a === filler ? 'Z' : filler));
      i += 1;
    } else {
      out.push(a + b);
      i += 2;
    }
  }
  return out;
}

export const playfair = {
  id: 'playfair',
  name: 'Playfair',
  aka: ['Wheatstone-Playfair'],
  category: 'Polygraphic',
  era: 'Classical',
  year: '1854',
  inventor: 'Charles Wheatstone',
  strength: 'weak',
  summary: 'Encrypts letter pairs by their rectangle in a 5x5 keyed square.',
  detail:
    'Wheatstone invented it; Lord Playfair promoted it, and the British Army carried it through the Boer War and into the First World War. Pairs in the same row or column shift along it, otherwise each letter takes the column of its partner. Working on 600 digraphs instead of 26 letters blunts frequency analysis but does not stop it — digraph frequencies leak, and repeated pairs give the square away.',
  keys: [
    { name: 'keyword', label: 'Keyword', type: 'text', default: 'PLAYFAIR EXAMPLE' },
    { name: 'omit', label: 'Merged letter', type: 'select', default: 'J', options: [ { value: 'J', label: 'I/J share a cell' }, { value: 'Q', label: 'Q is dropped' } ] },
    { name: 'filler', label: 'Filler', type: 'text', default: 'X', help: 'Separates doubled letters and pads an odd tail.' },
  ],
  sample: 'HIDE THE GOLD IN THE TREE STUMP',
  encode: (text, k) => playfairRun(text, k, 1),
  decode: (text, k) => playfairRun(text, k, -1),
};

function playfairRun(text, k, direction) {
  const omit = (k.omit || 'J').toUpperCase();
  const square = playfairSquare(k.keyword, omit);
  const filler = ((k.filler || 'X').toUpperCase().replace(/[^A-Z]/g, '') || 'X')[0];
  let letters = onlyLetters(text);
  letters = omit === 'J' ? letters.replace(/J/g, 'I') : letters.replace(/Q/g, '');
  const pairs = direction === 1 ? digraphs(letters, filler, filler) : chunkPairs(letters);
  return pairs
    .map(([a, b]) => {
      const ia = square.indexOf(a);
      const ib = square.indexOf(b);
      if (ia < 0 || ib < 0) return '';
      const [ra, ca] = [Math.floor(ia / 5), ia % 5];
      const [rb, cb] = [Math.floor(ib / 5), ib % 5];
      if (ra === rb) return square[ra * 5 + mod(ca + direction, 5)] + square[rb * 5 + mod(cb + direction, 5)];
      if (ca === cb) return square[mod(ra + direction, 5) * 5 + ca] + square[mod(rb + direction, 5) * 5 + cb];
      return square[ra * 5 + cb] + square[rb * 5 + ca];
    })
    .join('');
}

function chunkPairs(letters) {
  const out = [];
  for (let i = 0; i + 1 < letters.length; i += 2) out.push(letters.slice(i, i + 2));
  return out;
}

export const twoSquare = {
  id: 'two-square',
  name: 'Two-square',
  aka: ['Double Playfair'],
  category: 'Polygraphic',
  era: 'Classical',
  year: '19th century',
  inventor: 'Félix Delastelle',
  strength: 'weak',
  summary: 'Two keyed squares; each letter of a pair is looked up in its own square.',
  detail:
    'A middle ground between Playfair and four-square. The vertical form stacks the squares and takes the opposite corners of the rectangle the pair forms. Same-column pairs pass through unchanged, which is a recognisable tell.',
  keys: [
    { name: 'top', label: 'Top keyword', type: 'text', default: 'EXAMPLE' },
    { name: 'bottom', label: 'Bottom keyword', type: 'text', default: 'KEYWORD' },
  ],
  sample: 'HELP ME OBIWAN KENOBI',
  encode: (text, k) => twoSquareRun(text, k),
  decode: (text, k) => twoSquareRun(text, k),
};

function twoSquareRun(text, k) {
  const top = playfairSquare(k.top);
  const bottom = playfairSquare(k.bottom);
  const letters = onlyLetters(text).replace(/J/g, 'I');
  const pairs = digraphs(letters, 'X', 'X');
  return pairs
    .map(([a, b]) => {
      const ia = top.indexOf(a);
      const ib = bottom.indexOf(b);
      if (ia < 0 || ib < 0) return '';
      const [ra, ca] = [Math.floor(ia / 5), ia % 5];
      const [rb, cb] = [Math.floor(ib / 5), ib % 5];
      if (ca === cb) return a + b;
      return top[ra * 5 + cb] + bottom[rb * 5 + ca];
    })
    .join('');
}

export const fourSquare = {
  id: 'four-square',
  name: 'Four-square',
  aka: [],
  category: 'Polygraphic',
  era: 'Classical',
  year: '1902',
  inventor: 'Félix Delastelle',
  strength: 'weak',
  summary: 'Four squares — two plain, two keyed — encipher a pair with no same-row special case.',
  detail:
    'The plaintext pair is located in the two plain squares on the diagonal, and the ciphertext is read from the two keyed squares. Unlike Playfair there are no degenerate cases, and doubled letters survive, so it hides more structure than its predecessor.',
  keys: [
    { name: 'topRight', label: 'Top-right keyword', type: 'text', default: 'EXAMPLE' },
    { name: 'bottomLeft', label: 'Bottom-left keyword', type: 'text', default: 'KEYWORD' },
  ],
  sample: 'HELP ME OBIWAN KENOBI',
  encode: (text, k) => fourSquareRun(text, k, true),
  decode: (text, k) => fourSquareRun(text, k, false),
};

function fourSquareRun(text, k, encoding) {
  const plain = playfairSquare('');
  const tr = playfairSquare(k.topRight);
  const bl = playfairSquare(k.bottomLeft);
  const letters = onlyLetters(text).replace(/J/g, 'I');
  const pairs = encoding ? digraphs(letters, 'X', 'X') : chunkPairs(letters);
  const from = encoding ? [plain, plain] : [tr, bl];
  const to = encoding ? [tr, bl] : [plain, plain];
  return pairs
    .map(([a, b]) => {
      const ia = from[0].indexOf(a);
      const ib = from[1].indexOf(b);
      if (ia < 0 || ib < 0) return '';
      const [ra, ca] = [Math.floor(ia / 5), ia % 5];
      const [rb, cb] = [Math.floor(ib / 5), ib % 5];
      return to[0][ra * 5 + cb] + to[1][rb * 5 + ca];
    })
    .join('');
}

/* ------------------------------- Hill ---------------------------------- */
function parseMatrix(spec) {
  const nums = (spec || '').split(/[^0-9-]+/).filter(Boolean).map(Number);
  const n = Math.round(Math.sqrt(nums.length));
  if (!nums.length || n * n !== nums.length) {
    throw new Error('Hill key must be a square matrix, e.g. "3 3 2 5" for 2x2.');
  }
  const m = [];
  for (let r = 0; r < n; r++) m.push(nums.slice(r * n, r * n + n).map((v) => mod(v, 26)));
  return m;
}

function determinant(m) {
  const n = m.length;
  if (n === 1) return m[0][0];
  if (n === 2) return m[0][0] * m[1][1] - m[0][1] * m[1][0];
  let det = 0;
  for (let c = 0; c < n; c++) {
    det += (c % 2 ? -1 : 1) * m[0][c] * determinant(minor(m, 0, c));
  }
  return det;
}

const minor = (m, row, col) =>
  m.filter((_, r) => r !== row).map((r) => r.filter((_, c) => c !== col));

function invertMatrix(m) {
  const n = m.length;
  const det = mod(determinant(m), 26);
  const detInv = modInverse(det, 26);
  if (detInv === null) {
    throw new Error(`Hill key is not invertible: determinant ${det} shares a factor with 26.`);
  }
  const out = [];
  for (let r = 0; r < n; r++) {
    out.push([]);
    for (let c = 0; c < n; c++) {
      const cofactor = ((r + c) % 2 ? -1 : 1) * (n === 1 ? 1 : determinant(minor(m, c, r)));
      out[r].push(mod(cofactor * detInv, 26));
    }
  }
  return out;
}

export const hill = {
  id: 'hill',
  name: 'Hill',
  aka: ['Matrix cipher'],
  category: 'Polygraphic',
  era: 'Modern',
  year: '1929',
  inventor: 'Lester S. Hill',
  strength: 'weak',
  summary: 'Multiplies blocks of letters by a matrix modulo 26.',
  detail:
    'The first cipher to work on more than three symbols at once with practical machinery, and the first built on linear algebra. Diffusion is excellent — one plaintext change alters a whole block — but linearity is fatal: n known plaintext blocks give a solvable system of equations and hand the key over.',
  keys: [
    { name: 'matrix', label: 'Key matrix', type: 'text', default: '3 3 2 5', help: 'Row-major, e.g. "3 3 2 5" (2x2) or nine numbers (3x3).' },
    { name: 'pad', label: 'Padding letter', type: 'text', default: 'X' },
  ],
  sample: 'SHORT EXAMPLE',
  validate: (k) => {
    try {
      invertMatrix(parseMatrix(k.matrix));
      return null;
    } catch (err) {
      return err.message;
    }
  },
  encode: (text, k) => hillRun(text, parseMatrix(k.matrix), k),
  decode: (text, k) => hillRun(text, invertMatrix(parseMatrix(k.matrix)), k),
};

function hillRun(text, m, k) {
  const n = m.length;
  const pad = ((k.pad || 'X').toUpperCase().replace(/[^A-Z]/g, '') || 'X')[0];
  let letters = onlyLetters(text);
  while (letters.length % n) letters += pad;
  let out = '';
  for (let i = 0; i < letters.length; i += n) {
    const block = [...letters.slice(i, i + n)].map((ch) => ch.charCodeAt(0) - 65);
    for (let r = 0; r < n; r++) {
      let sum = 0;
      for (let c = 0; c < n; c++) sum += m[r][c] * block[c];
      out += ALPHABET[mod(sum, 26)];
    }
  }
  return out;
}

/* ------------------------------ ADFGVX --------------------------------- */
function fractionate(text, k, letters6) {
  const size = letters6 ? 6 : 5;
  const square = polybiusSquare(k.square, size);
  const labels = letters6 ? 'ADFGVX' : 'ADFGX';
  const source = letters6
    ? (text || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    : onlyLetters(text).replace(/J/g, 'I');
  let stream = '';
  for (const ch of source) {
    const i = square.indexOf(ch);
    if (i < 0) continue;
    stream += labels[Math.floor(i / size)] + labels[i % size];
  }
  return { stream, square, labels, size };
}

function columnarEncode(stream, key) {
  const order = [...key.toUpperCase().replace(/[^A-Z]/g, '')]
    .map((ch, i) => ({ ch, i }))
    .sort((a, b) => (a.ch < b.ch ? -1 : a.ch > b.ch ? 1 : a.i - b.i));
  const width = order.length;
  if (!width) throw new Error('A transposition keyword is required.');
  const columns = Array.from({ length: width }, () => '');
  [...stream].forEach((ch, i) => {
    columns[i % width] += ch;
  });
  return order.map(({ i }) => columns[i]).join('');
}

function columnarDecode(text, key) {
  const order = [...key.toUpperCase().replace(/[^A-Z]/g, '')]
    .map((ch, i) => ({ ch, i }))
    .sort((a, b) => (a.ch < b.ch ? -1 : a.ch > b.ch ? 1 : a.i - b.i));
  const width = order.length;
  if (!width) throw new Error('A transposition keyword is required.');
  const rows = Math.ceil(text.length / width);
  const lengths = new Array(width).fill(0);
  for (let i = 0; i < text.length; i++) lengths[i % width]++;
  const columns = new Array(width);
  let pos = 0;
  for (const { i } of order) {
    columns[i] = text.slice(pos, pos + lengths[i]);
    pos += lengths[i];
  }
  let out = '';
  for (let r = 0; r < rows; r++) for (let c = 0; c < width; c++) if (columns[c][r]) out += columns[c][r];
  return out;
}

const adfgvxCipher = (id, letters6) => ({
  id,
  name: letters6 ? 'ADFGVX' : 'ADFGX',
  aka: letters6 ? ['German field cipher'] : [],
  category: 'Fractionating',
  era: 'Modern',
  year: letters6 ? '1918' : '1918',
  inventor: 'Fritz Nebel',
  strength: 'moderate',
  summary: letters6
    ? 'Fractionates letters and digits into six Morse-distinct symbols, then transposes them.'
    : 'Fractionates letters into five Morse-distinct symbols, then transposes them.',
  detail: letters6
    ? 'Introduced by the German Army in March 1918. The six letters A D F G V X were chosen because their Morse codes are hard to confuse over a noisy radio link. Substitution plus transposition was genuinely strong for the era; the French cryptanalyst Georges Painvin broke it under enormous pressure during the German spring offensive, losing 15 kg in the process.'
    : 'The five-symbol predecessor of ADFGVX, fielded in March 1918 for letters only. Painvin broke it within weeks by exploiting messages with identical beginnings.',
  keys: [
    { name: 'square', label: 'Square keyword', type: 'text', default: 'PRIVACY' },
    { name: 'key', label: 'Transposition keyword', type: 'text', default: 'GERMAN' },
  ],
  sample: letters6 ? 'ATTACK AT 1200 AM' : 'ATTACK AT DAWN',
  encode: (text, k) => {
    const { stream } = fractionate(text, k, letters6);
    return columnarEncode(stream, k.key || '');
  },
  decode: (text, k) => {
    const size = letters6 ? 6 : 5;
    const square = polybiusSquare(k.square, size);
    const labels = letters6 ? 'ADFGVX' : 'ADFGX';
    const body = (text || '').toUpperCase().split('').filter((ch) => labels.includes(ch)).join('');
    const stream = columnarDecode(body, k.key || '');
    let out = '';
    for (let i = 0; i + 1 < stream.length; i += 2) {
      out += square[labels.indexOf(stream[i]) * size + labels.indexOf(stream[i + 1])] || '';
    }
    return out;
  },
});

export const adfgx = adfgvxCipher('adfgx', false);
export const adfgvx = adfgvxCipher('adfgvx', true);

export default [playfair, twoSquare, fourSquare, hill, adfgx, adfgvx];
