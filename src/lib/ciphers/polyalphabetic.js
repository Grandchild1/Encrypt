/**
 * Polyalphabetic ciphers: the substitution alphabet changes as the message
 * advances, which flattens the frequency curve that sinks the monoalphabetics.
 * Breaking them is a two-step affair — recover the period, then solve each
 * column as an independent Caesar.
 */
import { ALPHABET, mapLetters, mod, onlyLetters, keyedAlphabet } from '../support.js';

/** Shared driver: `combine(plainValue, keyValue)` defines the family member. */
function keyedRun(text, keyLetters, combine, opts) {
  if (!keyLetters.length) throw new Error('This cipher needs a key of at least one letter.');
  return mapLetters(text, (v, i) => combine(v, keyLetters[i % keyLetters.length]), opts);
}

const keyValues = (key) => onlyLetters(key).split('').map((ch) => ch.charCodeAt(0) - 65);

export const vigenere = {
  id: 'vigenere',
  name: 'Vigenère',
  aka: ['le chiffre indéchiffrable'],
  category: 'Polyalphabetic',
  era: 'Renaissance',
  year: '1553',
  inventor: 'Giovan Battista Bellaso (misattributed to Blaise de Vigenère)',
  strength: 'weak',
  summary: 'A repeating keyword selects a different Caesar shift for each letter.',
  detail:
    'Bellaso published it in 1553; the name stuck to Vigenère, who described a stronger autokey version. It resisted analysis for three centuries and was called the indecipherable cipher until Babbage and Kasiski showed that repetitions in the ciphertext betray the key length. Once the period is known, each column is a plain Caesar.',
  keys: [{ name: 'key', label: 'Keyword', type: 'text', default: 'LEMON', help: 'Repeats across the message.' }],
  sample: 'ATTACK AT DAWN',
  encode: (t, k, o) => keyedRun(t, keyValues(k.key), (v, kv) => v + kv, o),
  decode: (t, k, o) => keyedRun(t, keyValues(k.key), (v, kv) => v - kv, o),
};

export const beaufort = {
  id: 'beaufort',
  name: 'Beaufort',
  aka: [],
  category: 'Polyalphabetic',
  era: 'Classical',
  year: '1857',
  inventor: 'Sir Francis Beaufort',
  strength: 'weak',
  summary: 'Subtracts the plaintext from the key, making the cipher its own inverse.',
  detail:
    'C = K - P mod 26. Because the operation is a reflection rather than a rotation, encoding and decoding are identical — the same convenience that made the Enigma reflector attractive, and the same reason no letter can ever encipher to itself.',
  keys: [{ name: 'key', label: 'Keyword', type: 'text', default: 'FORTIFICATION' }],
  sample: 'DEFEND THE EAST WALL',
  encode: (t, k, o) => keyedRun(t, keyValues(k.key), (v, kv) => kv - v, o),
  decode: (t, k, o) => keyedRun(t, keyValues(k.key), (v, kv) => kv - v, o),
};

export const variantBeaufort = {
  id: 'variant-beaufort',
  name: 'Variant Beaufort',
  aka: ['German variant'],
  category: 'Polyalphabetic',
  era: 'Classical',
  year: '19th century',
  inventor: 'Unknown',
  strength: 'weak',
  summary: 'Vigenère with the operations swapped: subtract to encipher, add to decipher.',
  detail:
    'C = P - K mod 26. Functionally it is a Vigenère with the complement of the key, so any Vigenère attack applies unchanged.',
  keys: [{ name: 'key', label: 'Keyword', type: 'text', default: 'LEMON' }],
  sample: 'ATTACK AT DAWN',
  encode: (t, k, o) => keyedRun(t, keyValues(k.key), (v, kv) => v - kv, o),
  decode: (t, k, o) => keyedRun(t, keyValues(k.key), (v, kv) => v + kv, o),
};

export const gronsfeld = {
  id: 'gronsfeld',
  name: 'Gronsfeld',
  aka: ['Numeric Vigenère'],
  category: 'Polyalphabetic',
  era: 'Classical',
  year: '17th century',
  inventor: 'Count Gronsfeld',
  strength: 'weak',
  summary: 'Vigenère with a digit key, so only ten of the twenty-six alphabets are ever used.',
  detail:
    'Easier to remember and to work by hand than a keyword, but restricting the shifts to 0-9 shrinks the key space badly and leaves the frequency profile noticeably lumpy.',
  keys: [{ name: 'key', label: 'Digit key', type: 'text', default: '31415', help: 'Digits only.' }],
  sample: 'MEET AT MIDNIGHT',
  encode: (t, k, o) => keyedRun(t, digitKey(k.key), (v, kv) => v + kv, o),
  decode: (t, k, o) => keyedRun(t, digitKey(k.key), (v, kv) => v - kv, o),
};

const digitKey = (key) => (key || '').replace(/[^0-9]/g, '').split('').map(Number);

export const autokey = {
  id: 'autokey',
  name: 'Autokey',
  aka: ['Vigenère autokey'],
  category: 'Polyalphabetic',
  era: 'Renaissance',
  year: '1586',
  inventor: 'Blaise de Vigenère',
  strength: 'moderate',
  summary: 'The plaintext itself extends the key, so the key never repeats.',
  detail:
    'A short primer starts the key and the message continues it. Without a repeating period, Kasiski examination finds nothing — but the attack is to guess a primer length and slide probable plaintext along, since a correct guess makes the recovered text spill forward into readable English.',
  keys: [
    { name: 'key', label: 'Primer', type: 'text', default: 'QUEENLY' },
    { name: 'mode', label: 'Extend with', type: 'select', default: 'plaintext', options: [ { value: 'plaintext', label: 'Plaintext (Vigenère autokey)' }, { value: 'ciphertext', label: 'Ciphertext' } ] },
  ],
  sample: 'ATTACK AT DAWN',
  encode: (text, k, o) => {
    const primer = keyValues(k.key);
    if (!primer.length) throw new Error('Autokey needs a primer.');
    const stream = [...primer];
    let i = 0;
    return mapLetters(text, (v) => {
      const kv = stream[i];
      const c = mod(v + kv, 26);
      stream.push(k.mode === 'ciphertext' ? c : v);
      i++;
      return c;
    }, o);
  },
  decode: (text, k, o) => {
    const primer = keyValues(k.key);
    if (!primer.length) throw new Error('Autokey needs a primer.');
    const stream = [...primer];
    let i = 0;
    return mapLetters(text, (c) => {
      const kv = stream[i];
      const v = mod(c - kv, 26);
      stream.push(k.mode === 'ciphertext' ? c : v);
      i++;
      return v;
    }, o);
  },
};

export const runningKey = {
  id: 'running-key',
  name: 'Running key',
  aka: ['Book cipher (Vigenère form)'],
  category: 'Polyalphabetic',
  era: 'Classical',
  year: '19th century',
  inventor: 'Unknown',
  strength: 'moderate',
  summary: 'Vigenère whose key is a long passage of text rather than a short word.',
  detail:
    'With a key as long as the message there is no period to find, but the key is English too — and two English texts added together leave statistical fingerprints that let an analyst peel both apart. A truly random key of the same length is the one-time pad, which is unbreakable; ordinary prose is not.',
  keys: [{ name: 'key', label: 'Key text', type: 'textarea', default: 'THE FIRST PAGE OF THE BOOK WE BOTH CARRY', help: 'Must be at least as long as the message.' }],
  sample: 'FLEE AT ONCE',
  encode: (t, k, o) => runOrFail(t, k, (v, kv) => v + kv, o),
  decode: (t, k, o) => runOrFail(t, k, (v, kv) => v - kv, o),
};

function runOrFail(text, k, combine, opts) {
  const key = keyValues(k.key);
  const needed = onlyLetters(text).length;
  if (key.length < needed) {
    throw new Error(`Key text is too short: ${needed} letters needed, ${key.length} supplied.`);
  }
  return mapLetters(text, (v, i) => combine(v, key[i]), opts);
}

const PORTA_ROWS = [
  'NOPQRSTUVWXYZABCDEFGHIJKLM',
  'ZNOPQRSTUVWXYBCDEFGHIJKLMA',
  'YZNOPQRSTUVWXCDEFGHIJKLMAB',
  'XYZNOPQRSTUVWDEFGHIJKLMABC',
  'WXYZNOPQRSTUVEFGHIJKLMABCD',
  'VWXYZNOPQRSTUFGHIJKLMABCDE',
  'UVWXYZNOPQRSTGHIJKLMABCDEF',
  'TUVWXYZNOPQRSHIJKLMABCDEFG',
  'STUVWXYZNOPQRIJKLMABCDEFGH',
  'RSTUVWXYZNOPQJKLMABCDEFGHI',
  'QRSTUVWXYZNOPKLMABCDEFGHIJ',
  'PQRSTUVWXYZNOLMABCDEFGHIJK',
  'OPQRSTUVWXYZNMABCDEFGHIJKL',
];

export const porta = {
  id: 'porta',
  name: 'Porta',
  aka: ['della Porta cipher'],
  category: 'Polyalphabetic',
  era: 'Renaissance',
  year: '1563',
  inventor: 'Giovanni Battista della Porta',
  strength: 'weak',
  summary: 'A reciprocal polyalphabetic using thirteen alphabets, one per key-letter pair.',
  detail:
    'Key letters are paired (A/B share a row, C/D share the next) so only thirteen alphabets exist. Each row swaps the two halves of the alphabet, which makes the cipher reciprocal: the same table both encrypts and decrypts.',
  keys: [{ name: 'key', label: 'Keyword', type: 'text', default: 'CHAOS' }],
  sample: 'PORTA TABLE CIPHER',
  encode: (t, k, o) => portaRun(t, k, o),
  decode: (t, k, o) => portaRun(t, k, o),
};

function portaRun(text, k, opts) {
  const key = keyValues(k.key);
  if (!key.length) throw new Error('Porta needs a keyword.');
  return mapLetters(text, (v, i) => PORTA_ROWS[Math.floor(key[i % key.length] / 2)].charCodeAt(v) - 65, opts);
}

export const trithemius = {
  id: 'trithemius',
  name: 'Trithemius',
  aka: ['Progressive key cipher'],
  category: 'Polyalphabetic',
  era: 'Renaissance',
  year: '1508',
  inventor: 'Johannes Trithemius',
  strength: 'broken',
  summary: 'Shifts by one more place at every letter — a Vigenère with the key ABCDEF...',
  detail:
    'Published in Polygraphia, the first printed book on cryptography. The tabula recta it introduced is the same square Vigenère later keyed with a word; on its own the progression is fixed, so there is effectively no key at all.',
  keys: [
    { name: 'start', label: 'Starting shift', type: 'number', default: 0, min: 0, max: 25 },
    { name: 'step', label: 'Step', type: 'number', default: 1, min: 1, max: 25 },
  ],
  sample: 'PROGRESSIVE KEY',
  encode: (t, k, o) => mapLetters(t, (v, i) => v + Number(k.start || 0) + i * Number(k.step || 1), o),
  decode: (t, k, o) => mapLetters(t, (v, i) => v - Number(k.start || 0) - i * Number(k.step || 1), o),
};

export const alberti = {
  id: 'alberti',
  name: 'Alberti disk',
  aka: ['Cipher disk'],
  category: 'Polyalphabetic',
  era: 'Renaissance',
  year: '1467',
  inventor: 'Leon Battista Alberti',
  strength: 'weak',
  summary: 'Two concentric alphabets; the inner disk is rotated every few letters.',
  detail:
    'The first true polyalphabetic cipher, and the first mechanical cipher device. Alberti turned the inner disk periodically, signalling the new setting with an index letter. Modelled here as a keyed inner alphabet that advances by a fixed step every n letters.',
  keys: [
    { name: 'inner', label: 'Inner alphabet', type: 'text', default: 'GKGKGKGK', mono: true, help: 'Keyword that builds the inner disk.' },
    { name: 'period', label: 'Turn every', type: 'number', default: 4, min: 1, max: 26, help: 'Letters between rotations.' },
    { name: 'step', label: 'Turn by', type: 'number', default: 1, min: 1, max: 25 },
  ],
  sample: 'THE CIPHER DISK TURNS',
  encode: (text, k, o) => albertiRun(text, k, o, true),
  decode: (text, k, o) => albertiRun(text, k, o, false),
};

function albertiRun(text, k, opts, encoding) {
  const inner = keyedAlphabet(k.inner);
  const period = Math.max(1, Number(k.period) || 1);
  const step = Number(k.step) || 1;
  return mapLetters(text, (v, i) => {
    const turn = Math.floor(i / period) * step;
    if (encoding) return inner.charCodeAt(mod(v + turn, 26)) - 65;
    const index = inner.indexOf(ALPHABET[v]);
    return mod(index - turn, 26);
  }, opts);
}

/* --------------------------------------------------------------------------
 * Enigma I — a real rotor machine, not a caricature of one.
 * Rotor wirings, notches and the reflectors are the historical values, so
 * messages enciphered here match those from a period-correct machine.
 * ------------------------------------------------------------------------ */
const ROTORS = {
  I: { wiring: 'EKMFLGDQVZNTOWYHXUSPAIBRCJ', notch: 'Q' },
  II: { wiring: 'AJDKSIRUXBLHWTMCQGZNPYFVOE', notch: 'E' },
  III: { wiring: 'BDFHJLCPRTXVZNYEIWGAKMUSQO', notch: 'V' },
  IV: { wiring: 'ESOVPZJAYQUIRHXLNFTGKDCMWB', notch: 'J' },
  V: { wiring: 'VZBRGITYUPSDNHLXAWMJQOFECK', notch: 'Z' },
};
const REFLECTORS = {
  B: 'YRUHQSLDPXNGOKMIEBFZCWVJAT',
  C: 'FVPJIAOYEDRZXWGCTKUQSBNMHL',
};

function parsePlugboard(spec) {
  const wiring = [...ALPHABET];
  const pairs = (spec || '').toUpperCase().match(/[A-Z]{2}/g) || [];
  for (const pair of pairs) {
    const [a, b] = [pair.charCodeAt(0) - 65, pair.charCodeAt(1) - 65];
    wiring[a] = ALPHABET[b];
    wiring[b] = ALPHABET[a];
  }
  return wiring;
}

function enigmaMachine(k) {
  const order = (k.rotors || 'I II III').toUpperCase().trim().split(/\s+/);
  if (order.length !== 3 || order.some((r) => !ROTORS[r])) {
    throw new Error('Rotor order must be three of I II III IV V, e.g. "I II III".');
  }
  const letterValue = (s, i, fallback) => {
    const clean = (s || '').toUpperCase().replace(/[^A-Z]/g, '');
    return clean[i] ? clean.charCodeAt(i) - 65 : fallback;
  };
  const rings = [0, 1, 2].map((i) => letterValue(k.rings, i, 0));
  const positions = [0, 1, 2].map((i) => letterValue(k.positions, i, 0));
  const reflector = REFLECTORS[(k.reflector || 'B').toUpperCase()] || REFLECTORS.B;
  const plug = parsePlugboard(k.plugboard);
  // Rotors are addressed right-to-left the way the machine steps them.
  const stack = order
    .map((name, i) => ({
      wiring: ROTORS[name].wiring,
      notch: ROTORS[name].notch.charCodeAt(0) - 65,
      ring: rings[i],
      pos: positions[i],
    }))
    .reverse();

  const step = () => {
    const [right, middle, left] = stack;
    const middleAtNotch = middle.pos === middle.notch;
    if (middleAtNotch) {
      middle.pos = mod(middle.pos + 1, 26);
      left.pos = mod(left.pos + 1, 26);
    } else if (right.pos === right.notch) {
      middle.pos = mod(middle.pos + 1, 26);
    }
    right.pos = mod(right.pos + 1, 26);
  };

  const through = (rotor, value, reverse) => {
    const shifted = mod(value + rotor.pos - rotor.ring, 26);
    const mapped = reverse
      ? rotor.wiring.indexOf(ALPHABET[shifted])
      : rotor.wiring.charCodeAt(shifted) - 65;
    return mod(mapped - rotor.pos + rotor.ring, 26);
  };

  return (value) => {
    step();
    let v = plug[value].charCodeAt(0) - 65;
    for (const rotor of stack) v = through(rotor, v, false);
    v = reflector.charCodeAt(v) - 65;
    for (let i = stack.length - 1; i >= 0; i--) v = through(stack[i], v, true);
    return plug[v].charCodeAt(0) - 65;
  };
}

export const enigma = {
  id: 'enigma',
  name: 'Enigma I',
  aka: ['Wehrmacht Enigma'],
  category: 'Machine',
  era: 'Modern',
  year: '1918',
  inventor: 'Arthur Scherbius',
  strength: 'moderate',
  summary: 'A three-rotor electromechanical machine with reflector and plugboard.',
  detail:
    'Each keypress steps the rotors, so the substitution alphabet changes every letter and the period runs to 16,900. The reflector makes the machine self-reciprocal — and guarantees no letter ever encodes to itself, the crib-dragging weakness Rejewski, Turing and the Bletchley Park bombes exploited. The wirings, notches and reflectors used here are the historical Wehrmacht values.',
  keys: [
    { name: 'rotors', label: 'Rotor order (left→right)', type: 'text', default: 'I II III', help: 'Three of I II III IV V.' },
    { name: 'reflector', label: 'Reflector', type: 'select', default: 'B', options: [ { value: 'B', label: 'UKW-B' }, { value: 'C', label: 'UKW-C' } ] },
    { name: 'rings', label: 'Ring settings', type: 'text', default: 'AAA', help: 'Ringstellung, three letters.' },
    { name: 'positions', label: 'Start positions', type: 'text', default: 'AAA', help: 'Grundstellung, three letters.' },
    { name: 'plugboard', label: 'Plugboard', type: 'text', default: '', help: 'Letter pairs, e.g. "AV BS CG DL".' },
  ],
  sample: 'ENIGMA MACHINE',
  reciprocal: true,
  encode: (text, k, o) => {
    const machine = enigmaMachine(k);
    return mapLetters(text, (v) => machine(v), o);
  },
  decode: (text, k, o) => {
    const machine = enigmaMachine(k);
    return mapLetters(text, (v) => machine(v), o);
  },
};

/* --------------------------------------------------------------------------
 * Chaocipher — Byrne's two-disk system, unsolved from 1918 until the papers
 * were donated to the National Cryptologic Museum in 2010.
 * ------------------------------------------------------------------------ */
function chaoStep(left, right, position) {
  // Left (ciphertext) alphabet: zenith is index 0.
  let l = left.slice(position) + left.slice(0, position);
  let r = right.slice(position) + right.slice(0, position);
  // Left: take the letter at index 1, shift 2..13 left, reinsert at 13.
  l = l[0] + l.slice(2, 14) + l[1] + l.slice(14);
  // Right: rotate one more, then take index 2 and reinsert at 13.
  r = r.slice(1) + r[0];
  r = r.slice(0, 2) + r.slice(3, 14) + r[2] + r.slice(14);
  return [l, r];
}

function chaoRun(text, k, encoding) {
  let left = keyedAlphabet(k.left);
  let right = keyedAlphabet(k.right);
  const letters = onlyLetters(text);
  let out = '';
  for (const ch of letters) {
    const index = encoding ? right.indexOf(ch) : left.indexOf(ch);
    if (index < 0) continue;
    out += encoding ? left[index] : right[index];
    [left, right] = chaoStep(left, right, index);
  }
  return out;
}

export const chaocipher = {
  id: 'chaocipher',
  name: 'Chaocipher',
  aka: ["Byrne's cipher"],
  category: 'Machine',
  era: 'Modern',
  year: '1918',
  inventor: 'John F. Byrne',
  strength: 'strong',
  summary: 'Two alphabets that permute themselves after every letter enciphered.',
  detail:
    'Byrne claimed his pocket-sized device was unbreakable and offered a prize nobody claimed; the method stayed secret until his family donated the papers in 2010. Both disks are re-permuted after each letter, so the cipher is dynamically self-modifying and has no period at all.',
  keys: [
    { name: 'left', label: 'Left (cipher) alphabet', type: 'text', default: 'HXUCZVAMDSLKPEFJRIGTWOBNYQ', mono: true },
    { name: 'right', label: 'Right (plain) alphabet', type: 'text', default: 'PTLNBQDEOYSFAVZKGJRIHWXUMC', mono: true },
  ],
  sample: 'WELLDONE IS BETTER THAN WELLSAID',
  encode: (t, k) => chaoRun(t, k, true),
  decode: (t, k) => chaoRun(t, k, false),
};

export default [
  vigenere,
  beaufort,
  variantBeaufort,
  gronsfeld,
  autokey,
  runningKey,
  porta,
  trithemius,
  alberti,
  enigma,
  chaocipher,
];
