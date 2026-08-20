/**
 * Monoalphabetic ciphers: one fixed substitution applied to the whole message.
 * Every cipher in this file falls to frequency analysis, which is exactly why
 * the cracker has such an easy time with them.
 */
import {
  ALPHABET,
  mapLetters,
  mod,
  modInverse,
  coprimes,
  keyedAlphabet,
  onlyLetters,
  group,
} from '../support.js';

const shiftCipher = (amount) => ({
  encode: (text, k, o) => mapLetters(text, (v) => v + amount(k), o),
  decode: (text, k, o) => mapLetters(text, (v) => v - amount(k), o),
});

export const caesar = {
  id: 'caesar',
  name: 'Caesar',
  aka: ['Shift cipher', 'ROT-n'],
  category: 'Substitution',
  era: 'Ancient',
  year: 'c. 50 BC',
  inventor: 'Julius Caesar',
  strength: 'broken',
  summary: 'Slides the alphabet along by a fixed number of places.',
  detail:
    'Each letter is replaced by the one a fixed distance further along the alphabet, wrapping round at Z. Suetonius records Caesar using a shift of three for military dispatches. With only 25 possible keys it is broken by trying all of them — the cracker scores every shift with chi-squared against English letter frequencies and returns the winner instantly.',
  keys: [
    { name: 'shift', label: 'Shift', type: 'number', default: 3, min: -25, max: 25, help: 'Places to slide the alphabet.' },
  ],
  sample: 'ATTACK AT DAWN',
  ...shiftCipher((k) => Number(k.shift) || 0),
};

export const rot13 = {
  id: 'rot13',
  name: 'ROT13',
  aka: ['Caesar 13'],
  category: 'Substitution',
  era: 'Modern',
  year: '1980s',
  inventor: 'Usenet convention',
  strength: 'broken',
  summary: 'Caesar with a shift of thirteen, so encoding and decoding are the same operation.',
  detail:
    'Because thirteen is half of twenty-six, applying ROT13 twice returns the original text. It was never meant as security — Usenet used it to hide spoilers and punchlines from casual reading.',
  keys: [],
  sample: 'SPOILER AHEAD',
  ...shiftCipher(() => 13),
};

export const atbash = {
  id: 'atbash',
  name: 'Atbash',
  aka: ['Hebrew mirror cipher'],
  category: 'Substitution',
  era: 'Ancient',
  year: 'c. 600 BC',
  inventor: 'Hebrew scribes',
  strength: 'broken',
  summary: 'Mirrors the alphabet: A becomes Z, B becomes Y.',
  detail:
    'Named for the first, last, second and second-to-last letters of the Hebrew alphabet (aleph-tav-beth-shin). It appears in the Book of Jeremiah, where Babel is written as Sheshach. There is no key at all, so recognising the cipher is the whole attack.',
  keys: [],
  sample: 'THE WRITING ON THE WALL',
  encode: (text, k, o) => mapLetters(text, (v) => 25 - v, o),
  decode: (text, k, o) => mapLetters(text, (v) => 25 - v, o),
};

export const affine = {
  id: 'affine',
  name: 'Affine',
  aka: ['Linear cipher'],
  category: 'Substitution',
  era: 'Classical',
  year: '19th century',
  inventor: 'Unknown',
  strength: 'broken',
  summary: 'Multiplies and then shifts each letter: E(x) = ax + b mod 26.',
  detail:
    'A generalisation of the Caesar cipher. The multiplier a must be coprime with 26 (there are twelve valid choices) so that the map can be inverted with a modular inverse. Twelve multipliers times twenty-six shifts gives 312 keys — trivially exhaustible.',
  keys: [
    { name: 'a', label: 'Multiplier (a)', type: 'select', default: 5, options: coprimes(26).map((n) => ({ value: n, label: String(n) })), help: 'Must be coprime with 26.' },
    { name: 'b', label: 'Shift (b)', type: 'number', default: 8, min: 0, max: 25 },
  ],
  sample: 'AFFINE CIPHERS ARE LINEAR',
  encode: (text, k, o) => mapLetters(text, (v) => (Number(k.a) || 1) * v + (Number(k.b) || 0), o),
  decode: (text, k, o) => {
    const inv = modInverse(Number(k.a) || 1, 26);
    if (inv === null) throw new Error(`Multiplier ${k.a} has no inverse mod 26 — pick a value coprime with 26.`);
    return mapLetters(text, (v) => inv * (v - (Number(k.b) || 0)), o);
  },
};

/** Shared machinery for "arbitrary 26-letter alphabet" ciphers. */
function substitute(text, from, to, opts) {
  const lookup = new Map();
  for (let i = 0; i < from.length; i++) lookup.set(from[i], to[i]);
  return mapLetters(text, (v) => (lookup.get(ALPHABET[v]) || ALPHABET[v]).charCodeAt(0) - 65, opts);
}

export const keywordSub = {
  id: 'keyword',
  name: 'Keyword substitution',
  aka: ['Keyed alphabet'],
  category: 'Substitution',
  era: 'Classical',
  year: '16th century',
  inventor: 'Unknown',
  strength: 'weak',
  summary: 'Builds the cipher alphabet from a keyword, then the unused letters in order.',
  detail:
    'The keyword ZEBRAS gives the cipher alphabet ZEBRASCDFGHIJKLMNOPQTUVWXY. It is memorable, which is its whole appeal, but the tail of the alphabet stays in order and gives the analyst an obvious foothold.',
  keys: [{ name: 'keyword', label: 'Keyword', type: 'text', default: 'ZEBRAS', help: 'Repeated letters are dropped.' }],
  sample: 'MEET ME AT THE OLD MILL',
  encode: (text, k, o) => substitute(text, ALPHABET, keyedAlphabet(k.keyword), o),
  decode: (text, k, o) => substitute(text, keyedAlphabet(k.keyword), ALPHABET, o),
};

export const simpleSub = {
  id: 'substitution',
  name: 'Simple substitution',
  aka: ['Monoalphabetic substitution', 'Cryptogram'],
  category: 'Substitution',
  era: 'Classical',
  year: '9th century',
  inventor: 'Described by al-Kindi',
  strength: 'weak',
  summary: 'An arbitrary one-to-one mapping of the alphabet — the newspaper cryptogram.',
  detail:
    'There are 26! (about 4 x 10^26) keys, so brute force is hopeless, yet the cipher is still weak: al-Kindi described breaking it by frequency analysis in the 9th century. The cracker uses simulated annealing over the key space, scoring candidates by quadgram fitness.',
  keys: [
    { name: 'alphabet', label: 'Cipher alphabet', type: 'text', default: 'QWERTYUIOPASDFGHJKLZXCVBNM', mono: true, help: 'All 26 letters, in the order A-Z maps onto.' },
  ],
  sample: 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG',
  validate: (k) => {
    const a = (k.alphabet || '').toUpperCase().replace(/[^A-Z]/g, '');
    if (a.length !== 26 || new Set(a).size !== 26) return 'Cipher alphabet must contain all 26 letters exactly once.';
    return null;
  },
  encode: (text, k, o) => substitute(text, ALPHABET, (k.alphabet || '').toUpperCase(), o),
  decode: (text, k, o) => substitute(text, (k.alphabet || '').toUpperCase(), ALPHABET, o),
};

export const a1z26 = {
  id: 'a1z26',
  name: 'A1Z26',
  aka: ['Letter numbers'],
  category: 'Encoding',
  era: 'Classical',
  year: 'Unknown',
  inventor: 'Folk cipher',
  strength: 'broken',
  summary: 'Replaces each letter with its position in the alphabet.',
  detail:
    'A schoolyard staple: A is 1, Z is 26. It hides nothing on its own, but it is a useful stage inside a larger construction — feed the numbers into a transposition or an additive key and it becomes the basis of the Nihilist cipher.',
  keys: [{ name: 'sep', label: 'Separator', type: 'text', default: '-', help: 'Placed between numbers.' }],
  sample: 'HELLO WORLD',
  encode: (text, k) => {
    const sep = k.sep ?? '-';
    return (text || '')
      .toUpperCase()
      .split(/(\s+)/)
      .map((word) =>
        /^\s+$/.test(word)
          ? word
          : [...word].filter((c) => c >= 'A' && c <= 'Z').map((c) => c.charCodeAt(0) - 64).join(sep),
      )
      .join('');
  },
  decode: (text, k) => {
    const sep = k.sep ?? '-';
    return (text || '')
      .split(/(\s+)/)
      .map((word) => {
        if (/^\s+$/.test(word)) return word;
        const parts = word.split(sep === '' ? /(?=\d)/ : sep).filter(Boolean);
        return parts.map((n) => ALPHABET[mod(parseInt(n, 10) - 1, 26)] || '').join('');
      })
      .join('');
  },
};

const BACON_A = 'AB';

export const baconian = {
  id: 'baconian',
  name: 'Baconian',
  aka: ["Bacon's biliteral cipher"],
  category: 'Steganographic',
  era: 'Renaissance',
  year: '1605',
  inventor: 'Francis Bacon',
  strength: 'broken',
  summary: 'Encodes each letter as five binary symbols, ready to hide in typography.',
  detail:
    'Bacon described writing the five-symbol groups as two subtly different typefaces so the message hides inside an innocent-looking cover text. The classic 24-letter variant merges I with J and U with V; the 26-letter variant keeps them distinct.',
  keys: [
    { name: 'variant', label: 'Variant', type: 'select', default: '26', options: [ { value: '26', label: '26 letters (distinct I/J, U/V)' }, { value: '24', label: '24 letters (I=J, U=V)' } ] },
    { name: 'symbols', label: 'Symbols', type: 'text', default: 'AB', help: 'The two symbols used, e.g. AB or 01.' },
  ],
  sample: 'HIDDEN IN PLAIN SIGHT',
  encode: (text, k) => {
    const sym = ((k.symbols || BACON_A) + BACON_A).slice(0, 2);
    const table = baconTable(k.variant);
    return onlyLetters(text)
      .split('')
      .map((ch) => {
        const code = table.encode[ch];
        return code ? [...code].map((b) => (b === 'A' ? sym[0] : sym[1])).join('') : '';
      })
      .join(' ');
  },
  decode: (text, k) => {
    const sym = ((k.symbols || BACON_A) + BACON_A).slice(0, 2);
    const table = baconTable(k.variant);
    const bits = (text || '')
      .toUpperCase()
      .split('')
      .map((ch) => (ch === sym[0].toUpperCase() ? 'A' : ch === sym[1].toUpperCase() ? 'B' : ''))
      .join('');
    let out = '';
    for (let i = 0; i + 5 <= bits.length; i += 5) out += table.decode[bits.slice(i, i + 5)] || '?';
    return out;
  },
};

function baconTable(variant) {
  const encode = {};
  const decode = {};
  const letters = ALPHABET.split('');
  if (variant === '24') {
    let index = 0;
    for (const ch of letters) {
      const canonical = ch === 'J' ? 'I' : ch === 'V' ? 'U' : ch;
      if (canonical !== ch) {
        encode[ch] = encode[canonical];
        continue;
      }
      const code = index.toString(2).padStart(5, '0').replace(/0/g, 'A').replace(/1/g, 'B');
      encode[ch] = code;
      decode[code] = ch;
      index++;
    }
  } else {
    letters.forEach((ch, i) => {
      const code = i.toString(2).padStart(5, '0').replace(/0/g, 'A').replace(/1/g, 'B');
      encode[ch] = code;
      decode[code] = ch;
    });
  }
  return { encode, decode };
}

/** Builds a Polybius square from a keyword. 5x5 merges J into I; 6x6 adds digits. */
export function polybiusSquare(keyword = '', size = 5, omit = 'J') {
  const pool = size === 6 ? ALPHABET + '0123456789' : ALPHABET.replace(omit, '');
  const seen = new Set();
  let square = '';
  for (const raw of (keyword || '').toUpperCase()) {
    const ch = size === 5 && raw === omit ? (omit === 'J' ? 'I' : 'C') : raw;
    if (pool.includes(ch) && !seen.has(ch)) {
      seen.add(ch);
      square += ch;
    }
  }
  for (const ch of pool) if (!seen.has(ch)) square += ch;
  return square.slice(0, size * size);
}

export const polybius = {
  id: 'polybius',
  name: 'Polybius square',
  aka: ['Checkerboard cipher'],
  category: 'Substitution',
  era: 'Ancient',
  year: 'c. 150 BC',
  inventor: 'Polybius',
  strength: 'broken',
  summary: 'Turns each letter into its row and column in a 5x5 grid.',
  detail:
    'Polybius devised the square for signalling with torches — two sets of torches gave the coordinates of a letter. It halves the alphabet into digits, which makes it the foundation of the Nihilist, bifid and ADFGX ciphers that came later.',
  keys: [
    { name: 'keyword', label: 'Keyword', type: 'text', default: '', help: 'Optional — fills the grid before the remaining letters.' },
    { name: 'labels', label: 'Coordinate labels', type: 'text', default: '12345', help: 'Five symbols naming the rows and columns.' },
  ],
  sample: 'POLYBIUS SIGNALS BY TORCHLIGHT',
  encode: (text, k) => {
    const square = polybiusSquare(k.keyword, 5);
    const labels = (k.labels || '12345').padEnd(5, '12345').slice(0, 5);
    return onlyLetters(text)
      .replace(/J/g, 'I')
      .split('')
      .map((ch) => {
        const i = square.indexOf(ch);
        return i < 0 ? '' : labels[Math.floor(i / 5)] + labels[i % 5];
      })
      .join(' ');
  },
  decode: (text, k) => {
    const square = polybiusSquare(k.keyword, 5);
    const labels = (k.labels || '12345').padEnd(5, '12345').slice(0, 5);
    const codes = (text || '').toUpperCase().split('').filter((ch) => labels.includes(ch));
    let out = '';
    for (let i = 0; i + 1 < codes.length; i += 2) {
      out += square[labels.indexOf(codes[i]) * 5 + labels.indexOf(codes[i + 1])] || '';
    }
    return out;
  },
};

export const nihilist = {
  id: 'nihilist',
  name: 'Nihilist',
  aka: ['Russian Nihilist cipher'],
  category: 'Substitution',
  era: 'Classical',
  year: '1880s',
  inventor: 'Russian Nihilist movement',
  strength: 'weak',
  summary: 'Polybius coordinates added to a repeating numeric key.',
  detail:
    'Russian revolutionaries turned the plaintext into two-digit Polybius numbers, then added a keyword — also converted to numbers — digit-pair by digit-pair with no carrying discipline beyond simple addition. The result is a numeric Vigenère, and it breaks the same way once the period is found.',
  keys: [
    { name: 'square', label: 'Square keyword', type: 'text', default: 'ZEBRAS' },
    { name: 'key', label: 'Additive key', type: 'text', default: 'RUSSIA' },
  ],
  sample: 'DYNAMITE WINTER PALACE',
  encode: (text, k) => {
    const square = polybiusSquare(k.square, 5);
    const value = (ch) => {
      const i = square.indexOf(ch === 'J' ? 'I' : ch);
      return i < 0 ? null : (Math.floor(i / 5) + 1) * 10 + (i % 5) + 1;
    };
    const keyNums = onlyLetters(k.key).split('').map(value).filter((n) => n !== null);
    if (!keyNums.length) throw new Error('Nihilist needs an additive key.');
    return onlyLetters(text)
      .split('')
      .map(value)
      .filter((n) => n !== null)
      .map((n, i) => n + keyNums[i % keyNums.length])
      .join(' ');
  },
  decode: (text, k) => {
    const square = polybiusSquare(k.square, 5);
    const value = (ch) => {
      const i = square.indexOf(ch === 'J' ? 'I' : ch);
      return i < 0 ? null : (Math.floor(i / 5) + 1) * 10 + (i % 5) + 1;
    };
    const keyNums = onlyLetters(k.key).split('').map(value).filter((n) => n !== null);
    if (!keyNums.length) throw new Error('Nihilist needs an additive key.');
    return (text || '')
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map((token, i) => {
        const n = parseInt(token, 10) - keyNums[i % keyNums.length];
        const row = Math.floor(n / 10) - 1;
        const col = (n % 10) - 1;
        return square[row * 5 + col] || '?';
      })
      .join('');
  },
};

export const straddling = {
  id: 'straddling',
  name: 'Straddling checkerboard',
  aka: ['Checkerboard substitution'],
  category: 'Fractionating',
  era: 'Modern',
  year: '1930s',
  inventor: 'Soviet intelligence',
  strength: 'weak',
  summary: 'A variable-length digit code: eight common letters take one digit, the rest take two.',
  detail:
    'Because the eight most frequent letters use a single digit, the output is shorter and the digit stream is harder to segment than fixed-width Polybius. Soviet agents combined it with a one-time additive pad to produce the VIC cipher, one of the strongest hand systems ever fielded.',
  keys: [
    { name: 'alphabet', label: 'Board alphabet', type: 'text', default: 'ETAONRISBCDFGHJKLMPQUVWXYZ', mono: true, help: '26 letters; the first eight get single-digit codes.' },
    { name: 'blanks', label: 'Escape digits', type: 'text', default: '26', help: 'The two digits that introduce a two-digit code.' },
  ],
  sample: 'RENDEZVOUS AT MIDNIGHT',
  encode: (text, k) => {
    const board = straddleBoard(k);
    return onlyLetters(text).split('').map((ch) => board.encode[ch] || '').join('');
  },
  decode: (text, k) => {
    const board = straddleBoard(k);
    const digits = (text || '').replace(/[^0-9]/g, '');
    let out = '';
    for (let i = 0; i < digits.length; ) {
      if (board.escapes.includes(digits[i])) {
        out += board.decode[digits.slice(i, i + 2)] || '?';
        i += 2;
      } else {
        out += board.decode[digits[i]] || '?';
        i += 1;
      }
    }
    return out;
  },
};

function straddleBoard(k) {
  const letters = (k.alphabet || 'ETAONRISBCDFGHJKLMPQUVWXYZ').toUpperCase().replace(/[^A-Z]/g, '');
  const escapes = ((k.blanks || '26') + '26').slice(0, 2).split('');
  const encode = {};
  const decode = {};
  const singles = '0123456789'.split('').filter((d) => !escapes.includes(d));
  let index = 0;
  for (const d of singles) {
    const ch = letters[index++];
    if (!ch) break;
    encode[ch] = d;
    decode[d] = ch;
  }
  for (const esc of escapes) {
    for (let d = 0; d < 10; d++) {
      const ch = letters[index++];
      if (!ch) break;
      const code = esc + d;
      encode[ch] = code;
      decode[code] = ch;
    }
  }
  return { encode, decode, escapes };
}

/** Bifid and trifid fractionate coordinates, then transpose them. */
export const bifid = {
  id: 'bifid',
  name: 'Bifid',
  aka: [],
  category: 'Fractionating',
  era: 'Classical',
  year: '1901',
  inventor: 'Félix Delastelle',
  strength: 'moderate',
  summary: 'Splits letters into Polybius coordinates, reads them in rows, then recombines.',
  detail:
    'Delastelle noticed that writing the row coordinates on one line and the column coordinates below, then reading the pairs off horizontally, diffuses each plaintext letter across two ciphertext letters. The period controls how far that diffusion reaches.',
  keys: [
    { name: 'keyword', label: 'Square keyword', type: 'text', default: 'BIFID' },
    { name: 'period', label: 'Period', type: 'number', default: 5, min: 0, max: 30, help: '0 means the whole message is one block.' },
  ],
  sample: 'DEFEND THE EAST WALL',
  encode: (text, k) => {
    const square = polybiusSquare(k.keyword, 5);
    const letters = onlyLetters(text).replace(/J/g, 'I');
    const period = Number(k.period) > 0 ? Number(k.period) : letters.length || 1;
    let out = '';
    for (let start = 0; start < letters.length; start += period) {
      const block = letters.slice(start, start + period);
      const rows = [];
      const cols = [];
      for (const ch of block) {
        const i = square.indexOf(ch);
        rows.push(Math.floor(i / 5));
        cols.push(i % 5);
      }
      const stream = [...rows, ...cols];
      for (let i = 0; i + 1 < stream.length; i += 2) out += square[stream[i] * 5 + stream[i + 1]];
    }
    return out;
  },
  decode: (text, k) => {
    const square = polybiusSquare(k.keyword, 5);
    const letters = onlyLetters(text).replace(/J/g, 'I');
    const period = Number(k.period) > 0 ? Number(k.period) : letters.length || 1;
    let out = '';
    for (let start = 0; start < letters.length; start += period) {
      const block = letters.slice(start, start + period);
      const stream = [];
      for (const ch of block) {
        const i = square.indexOf(ch);
        stream.push(Math.floor(i / 5), i % 5);
      }
      const half = block.length;
      const rows = stream.slice(0, half);
      const cols = stream.slice(half);
      for (let i = 0; i < half; i++) out += square[rows[i] * 5 + cols[i]];
    }
    return out;
  },
};

const TRIFID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ.';

export const trifid = {
  id: 'trifid',
  name: 'Trifid',
  aka: [],
  category: 'Fractionating',
  era: 'Classical',
  year: '1902',
  inventor: 'Félix Delastelle',
  strength: 'moderate',
  summary: 'Bifid in three dimensions: each letter becomes three coordinates in a 3x3x3 cube.',
  detail:
    'Twenty-seven cells hold the alphabet plus one filler symbol. Spreading each letter over three coordinates and then transposing them gives better diffusion than bifid, at the cost of a much fussier hand procedure.',
  keys: [
    { name: 'keyword', label: 'Cube keyword', type: 'text', default: 'TRIFID' },
    { name: 'period', label: 'Period', type: 'number', default: 5, min: 0, max: 30 },
  ],
  sample: 'AIDE TOI LE CIEL TAIDERA',
  encode: (text, k) => trifidRun(text, k, true),
  decode: (text, k) => trifidRun(text, k, false),
};

function trifidCube(keyword) {
  const seen = new Set();
  let cube = '';
  for (const ch of (keyword || '').toUpperCase()) {
    if (TRIFID_ALPHABET.includes(ch) && !seen.has(ch)) {
      seen.add(ch);
      cube += ch;
    }
  }
  for (const ch of TRIFID_ALPHABET) if (!seen.has(ch)) cube += ch;
  return cube;
}

function trifidRun(text, k, encoding) {
  const cube = trifidCube(k.keyword);
  const letters = (text || '').toUpperCase().replace(/[^A-Z.]/g, '');
  const period = Number(k.period) > 0 ? Number(k.period) : letters.length || 1;
  let out = '';
  for (let start = 0; start < letters.length; start += period) {
    const block = letters.slice(start, start + period);
    const digits = [];
    for (const ch of block) {
      const i = cube.indexOf(ch);
      digits.push(Math.floor(i / 9), Math.floor(i / 3) % 3, i % 3);
    }
    if (encoding) {
      const layers = [[], [], []];
      for (let i = 0; i < block.length; i++) {
        layers[0].push(digits[i * 3]);
        layers[1].push(digits[i * 3 + 1]);
        layers[2].push(digits[i * 3 + 2]);
      }
      const stream = [...layers[0], ...layers[1], ...layers[2]];
      for (let i = 0; i < block.length; i++) {
        out += cube[stream[i * 3] * 9 + stream[i * 3 + 1] * 3 + stream[i * 3 + 2]];
      }
    } else {
      const n = block.length;
      for (let i = 0; i < n; i++) {
        out += cube[digits[i] * 9 + digits[n + i] * 3 + digits[2 * n + i]];
      }
    }
  }
  return out;
}

const PIGPEN_GLYPHS = '⊔⊐⊏⊓⌐¬⌊⌋⌈⌉⌜⌝⌞⌟◺◿◸◹▽△◁▷⨅⨆⋀⋁';

export const pigpen = {
  id: 'pigpen',
  name: 'Pigpen',
  aka: ['Masonic cipher', 'Freemason cipher'],
  category: 'Substitution',
  era: 'Classical',
  year: '18th century',
  inventor: 'Freemasons',
  strength: 'broken',
  summary: 'Replaces letters with the fragment of grid they sit in.',
  detail:
    'Letters are laid out in two tic-tac-toe grids and two X grids; each letter is drawn as the lines around its cell, with a dot for the second set. Freemasons used it for records and gravestones. As a plain monoalphabetic substitution it offers no real secrecy — here the glyphs are rendered as box-drawing characters so the text stays copyable.',
  keys: [],
  sample: 'FREEMASON RECORDS',
  encode: (text) =>
    (text || '')
      .toUpperCase()
      .split('')
      .map((ch) => (ch >= 'A' && ch <= 'Z' ? PIGPEN_GLYPHS[ch.charCodeAt(0) - 65] : ch))
      .join(''),
  decode: (text) =>
    (text || '')
      .split('')
      .map((ch) => {
        const i = PIGPEN_GLYPHS.indexOf(ch);
        return i < 0 ? ch : ALPHABET[i];
      })
      .join(''),
};

export default [
  caesar,
  rot13,
  atbash,
  affine,
  keywordSub,
  simpleSub,
  a1z26,
  baconian,
  polybius,
  nihilist,
  straddling,
  bifid,
  trifid,
  pigpen,
];
