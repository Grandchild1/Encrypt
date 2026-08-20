/**
 * Stream, machine and modern ciphers. These operate on bytes rather than
 * letters, so they carry an output-encoding key: the ciphertext is binary and
 * has to be written as hex or Base64 to survive a text box.
 */
import {
  ALPHABET,
  mod,
  onlyLetters,
  bytesToHex,
  hexToBytes,
  textToBytes,
  bytesToText,
  bytesToBase64,
  base64ToBytes,
  mapLetters,
} from '../support.js';

const OUTPUT_KEY = {
  name: 'output',
  label: 'Output as',
  type: 'select',
  default: 'hex',
  options: [
    { value: 'hex', label: 'Hexadecimal' },
    { value: 'base64', label: 'Base64' },
  ],
};

const packBytes = (bytes, how) => (how === 'base64' ? bytesToBase64(bytes) : bytesToHex(bytes));
const unpackBytes = (text, how) =>
  how === 'base64' ? base64ToBytes(text) : hexToBytes(text);

/** Key material from either a passphrase or a hex string. */
function keyBytes(key, asHex) {
  const bytes = asHex ? hexToBytes(key) : textToBytes(key || '');
  if (!bytes.length) throw new Error('A key is required.');
  return bytes;
}

export const xorCipher = {
  id: 'xor',
  name: 'XOR',
  aka: ['Repeating-key XOR'],
  category: 'Stream',
  era: 'Modern',
  year: '1917',
  inventor: 'Gilbert Vernam (as a principle)',
  strength: 'weak',
  summary: 'Exclusive-ors every byte against a repeating key.',
  detail:
    'The bitwise cousin of Vigenère, and just as breakable: the key length falls out of the Hamming distance between blocks, and each key byte then falls to single-byte frequency analysis. It is unbreakable only when the key is random and never reused — that special case is the one-time pad.',
  keys: [
    { name: 'key', label: 'Key', type: 'text', default: 'ICE' },
    { name: 'keyHex', label: 'Key is hex', type: 'toggle', default: false },
    OUTPUT_KEY,
  ],
  sample: 'Burning them, forget the roses',
  encode: (text, k) => packBytes(xorBytes(textToBytes(text), keyBytes(k.key, k.keyHex)), k.output),
  decode: (text, k) => bytesToText(xorBytes(unpackBytes(text, k.output), keyBytes(k.key, k.keyHex))),
};

function xorBytes(data, key) {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ key[i % key.length];
  return out;
}

export const oneTimePad = {
  id: 'one-time-pad',
  name: 'One-time pad',
  aka: ['Vernam cipher'],
  category: 'Stream',
  era: 'Modern',
  year: '1917',
  inventor: 'Gilbert Vernam and Joseph Mauborgne',
  strength: 'strong',
  summary: 'Adds a truly random key, as long as the message and never reused.',
  detail:
    'Shannon proved in 1949 that this is the only cipher with perfect secrecy: every plaintext of the right length is equally consistent with the ciphertext, so no amount of computation helps. Every practical difficulty lives in the key — generating it randomly, delivering it, and destroying it after one use. Reuse collapses it into a running-key cipher, the mistake that gave Western analysts the Venona decrypts.',
  keys: [
    { name: 'pad', label: 'Pad (letters)', type: 'textarea', default: '', help: 'At least as long as the message. Use Generate to make one.' },
  ],
  generate: (text) => {
    const need = onlyLetters(text).length || 32;
    const bytes = crypto.getRandomValues(new Uint8Array(need));
    return { pad: [...bytes].map((b) => ALPHABET[b % 26]).join('') };
  },
  sample: 'ATTACK AT DAWN',
  encode: (text, k, o) => padRun(text, k, o, 1),
  decode: (text, k, o) => padRun(text, k, o, -1),
};

function padRun(text, k, opts, direction) {
  const pad = onlyLetters(k.pad);
  const need = onlyLetters(text).length;
  if (pad.length < need) {
    throw new Error(`Pad is too short: ${need} letters needed, ${pad.length} supplied.`);
  }
  return mapLetters(text, (v, i) => v + direction * (pad.charCodeAt(i) - 65), opts);
}

export const rc4 = {
  id: 'rc4',
  name: 'RC4',
  aka: ['ARC4', 'Rivest Cipher 4'],
  category: 'Stream',
  era: 'Modern',
  year: '1987',
  inventor: 'Ron Rivest',
  strength: 'weak',
  summary: 'A byte-oriented stream cipher built from a 256-entry permutation.',
  detail:
    'RSA Security kept it a trade secret until it was leaked anonymously to Cypherpunks in 1994. Its speed and tiny code made it ubiquitous — WEP, early TLS, WPA-TKIP — until biases in the first output bytes and the WEP key schedule broke it in practice. It is deprecated everywhere and included here as a piece of history you can actually run.',
  keys: [
    { name: 'key', label: 'Key', type: 'text', default: 'Secret' },
    { name: 'keyHex', label: 'Key is hex', type: 'toggle', default: false },
    { name: 'drop', label: 'Drop first N bytes', type: 'number', default: 0, min: 0, max: 3072, help: 'RC4-drop768 discards the biased opening of the keystream.' },
    OUTPUT_KEY,
  ],
  sample: 'Attack at dawn',
  encode: (text, k) => packBytes(rc4Bytes(textToBytes(text), keyBytes(k.key, k.keyHex), Number(k.drop) || 0), k.output),
  decode: (text, k) => bytesToText(rc4Bytes(unpackBytes(text, k.output), keyBytes(k.key, k.keyHex), Number(k.drop) || 0)),
};

function rc4Bytes(data, key, drop = 0) {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
  }
  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  for (let n = 0; n < drop + data.length; n++) {
    i = (i + 1) & 255;
    j = (j + s[i]) & 255;
    [s[i], s[j]] = [s[j], s[i]];
    if (n >= drop) out[n - drop] = data[n - drop] ^ s[(s[i] + s[j]) & 255];
  }
  return out;
}

/* ------------------------------ ChaCha20 -------------------------------- */
function chachaBlock(key, nonce, counter) {
  const state = new Uint32Array(16);
  const constants = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];
  state.set(constants, 0);
  for (let i = 0; i < 8; i++) {
    state[4 + i] =
      key[i * 4] | (key[i * 4 + 1] << 8) | (key[i * 4 + 2] << 16) | (key[i * 4 + 3] << 24);
  }
  state[12] = counter >>> 0;
  for (let i = 0; i < 3; i++) {
    state[13 + i] =
      nonce[i * 4] | (nonce[i * 4 + 1] << 8) | (nonce[i * 4 + 2] << 16) | (nonce[i * 4 + 3] << 24);
  }
  const x = Uint32Array.from(state);
  const rotl = (v, n) => ((v << n) | (v >>> (32 - n))) >>> 0;
  const quarter = (a, b, c, d) => {
    x[a] = (x[a] + x[b]) >>> 0; x[d] = rotl(x[d] ^ x[a], 16);
    x[c] = (x[c] + x[d]) >>> 0; x[b] = rotl(x[b] ^ x[c], 12);
    x[a] = (x[a] + x[b]) >>> 0; x[d] = rotl(x[d] ^ x[a], 8);
    x[c] = (x[c] + x[d]) >>> 0; x[b] = rotl(x[b] ^ x[c], 7);
  };
  for (let round = 0; round < 10; round++) {
    quarter(0, 4, 8, 12); quarter(1, 5, 9, 13); quarter(2, 6, 10, 14); quarter(3, 7, 11, 15);
    quarter(0, 5, 10, 15); quarter(1, 6, 11, 12); quarter(2, 7, 8, 13); quarter(3, 4, 9, 14);
  }
  const out = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const v = (x[i] + state[i]) >>> 0;
    out[i * 4] = v & 255;
    out[i * 4 + 1] = (v >>> 8) & 255;
    out[i * 4 + 2] = (v >>> 16) & 255;
    out[i * 4 + 3] = (v >>> 24) & 255;
  }
  return out;
}

function chachaBytes(data, key32, nonce12, counter) {
  const out = new Uint8Array(data.length);
  for (let offset = 0; offset < data.length; offset += 64) {
    const block = chachaBlock(key32, nonce12, counter + offset / 64);
    for (let i = 0; i < 64 && offset + i < data.length; i++) out[offset + i] = data[offset + i] ^ block[i];
  }
  return out;
}

/** Stretches a passphrase to 32 bytes with a simple deterministic mix. */
function stretchKey(key, isHex, length) {
  let bytes = keyBytes(key, isHex);
  if (bytes.length === length) return bytes;
  const out = new Uint8Array(length);
  let acc = 0x9e3779b9;
  for (let i = 0; i < length; i++) {
    acc = (Math.imul(acc ^ bytes[i % bytes.length], 0x85ebca6b) + i * 0x27d4eb2f) >>> 0;
    out[i] = (acc >>> 13) & 255;
  }
  // Fold the raw key in so identical prefixes do not collide.
  for (let i = 0; i < bytes.length; i++) out[i % length] ^= bytes[i];
  return out;
}

export const chacha20 = {
  id: 'chacha20',
  name: 'ChaCha20',
  aka: ['Bernstein stream cipher'],
  category: 'Stream',
  era: 'Contemporary',
  year: '2008',
  inventor: 'Daniel J. Bernstein',
  strength: 'strong',
  summary: 'A modern ARX stream cipher: twenty rounds of add, rotate and xor.',
  detail:
    'A refinement of Salsa20 with better diffusion per round. It is fast in software without special hardware, which is why TLS pairs it with Poly1305 for mobile clients, and why OpenSSH and WireGuard rely on it. The keystream depends on key, nonce and block counter, so reusing a nonce with the same key is fatal — exactly the XOR-reuse weakness, at scale.',
  keys: [
    { name: 'key', label: 'Key', type: 'text', default: 'correct horse battery staple' },
    { name: 'keyHex', label: 'Key is hex (32 bytes)', type: 'toggle', default: false },
    { name: 'nonce', label: 'Nonce', type: 'text', default: '000000000000000000000000', help: '12 bytes as 24 hex digits.' },
    { name: 'counter', label: 'Block counter', type: 'number', default: 1, min: 0, max: 4294967295 },
    OUTPUT_KEY,
  ],
  sample: 'Modern stream ciphers ride on nonces',
  encode: (text, k) => packBytes(chachaRun(textToBytes(text), k), k.output),
  decode: (text, k) => bytesToText(chachaRun(unpackBytes(text, k.output), k)),
};

function chachaRun(data, k) {
  const key = stretchKey(k.key, k.keyHex, 32);
  const nonceRaw = hexToBytes((k.nonce || '').padEnd(24, '0').slice(0, 24));
  const nonce = new Uint8Array(12);
  nonce.set(nonceRaw.slice(0, 12));
  return chachaBytes(data, key, nonce, Number(k.counter) || 0);
}

/* ------------------------------- AES-GCM -------------------------------- */
const subtle = () => {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error('WebCrypto is unavailable in this environment.');
  return c.subtle;
};

async function aesKey(passphrase, saltBytes, iterations) {
  const base = await subtle().importKey('raw', textToBytes(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export const aesGcm = {
  id: 'aes-gcm',
  name: 'AES-256-GCM',
  aka: ['Rijndael', 'Advanced Encryption Standard'],
  category: 'Modern',
  era: 'Contemporary',
  year: '2001',
  inventor: 'Joan Daemen and Vincent Rijmen',
  strength: 'strong',
  summary: 'The current standard block cipher in an authenticated mode.',
  detail:
    'Rijndael won the NIST competition in 2000 and became AES. GCM adds authentication, so tampering is detected rather than silently decrypted into garbage — the property every classical cipher on this shelf lacks. The passphrase is stretched with PBKDF2-SHA256 and a random salt, and a fresh random IV is generated for each encryption, so encrypting the same text twice gives different output. That is correct behaviour, not a bug.',
  keys: [
    { name: 'passphrase', label: 'Passphrase', type: 'text', default: 'correct horse battery staple' },
    { name: 'iterations', label: 'PBKDF2 iterations', type: 'number', default: 250000, min: 1000, max: 2000000 },
  ],
  sample: 'Authenticated encryption, at last',
  async: true,
  encode: async (text, k) => {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const iterations = Number(k.iterations) || 250000;
    const key = await aesKey(k.passphrase || '', salt, iterations);
    const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, textToBytes(text)));
    const blob = new Uint8Array(1 + 4 + salt.length + iv.length + cipher.length);
    blob[0] = 1; // version byte, so the format can grow later
    new DataView(blob.buffer).setUint32(1, iterations);
    blob.set(salt, 5);
    blob.set(iv, 5 + salt.length);
    blob.set(cipher, 5 + salt.length + iv.length);
    return bytesToBase64(blob);
  },
  decode: async (text, k) => {
    const blob = base64ToBytes((text || '').trim());
    if (blob.length < 30 || blob[0] !== 1) throw new Error('Not a Cipherworks AES-GCM blob.');
    const iterations = new DataView(blob.buffer, blob.byteOffset).getUint32(1);
    const salt = blob.slice(5, 21);
    const iv = blob.slice(21, 33);
    const body = blob.slice(33);
    const key = await aesKey(k.passphrase || '', salt, iterations);
    try {
      return bytesToText(new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv }, key, body)));
    } catch {
      throw new Error('Authentication failed — wrong passphrase, or the ciphertext was altered.');
    }
  },
};

export const sha256 = {
  id: 'sha256',
  name: 'SHA-256 digest',
  aka: ['SHA-2'],
  category: 'Modern',
  era: 'Contemporary',
  year: '2001',
  inventor: 'NSA',
  strength: 'strong',
  summary: 'A one-way hash — included so the shelf is honest about what it is not.',
  detail:
    'A hash is not a cipher: there is no key and nothing to decode, because the output is a fixed-size fingerprint of the input. It earns its place here because half the puzzles that look like ciphers are actually digests, and recognising one saves hours of pointless attack.',
  keys: [],
  sample: 'Fingerprint me',
  async: true,
  oneWay: true,
  encode: async (text) => bytesToHex(new Uint8Array(await subtle().digest('SHA-256', textToBytes(text)))),
  decode: () => {
    throw new Error('SHA-256 is a one-way hash — there is no decoding it.');
  },
};

/* ------------------------------ Solitaire ------------------------------- */
/** Schneier's Pontifex, played with a 54-card deck as a keystream generator. */
function solitaireDeck(key) {
  let deck = Array.from({ length: 54 }, (_, i) => i + 1); // 53 = A joker, 54 = B joker
  for (const ch of onlyLetters(key)) {
    deck = solitaireRound(deck);
    deck = countCut(deck, ch.charCodeAt(0) - 64);
  }
  return deck;
}

const moveDown = (deck, card, places) => {
  const out = [...deck];
  const i = out.indexOf(card);
  out.splice(i, 1);
  let target = i + places;
  if (target > out.length) target -= out.length;
  out.splice(target, 0, card);
  return out;
};

function tripleCut(deck) {
  const a = deck.indexOf(53);
  const b = deck.indexOf(54);
  const [first, second] = a < b ? [a, b] : [b, a];
  return [...deck.slice(second + 1), ...deck.slice(first, second + 1), ...deck.slice(0, first)];
}

function countCut(deck, count) {
  const n = Math.min(count, 53);
  const bottom = deck[deck.length - 1];
  const body = deck.slice(0, -1);
  return [...body.slice(n), ...body.slice(0, n), bottom];
}

function solitaireRound(deck) {
  let d = moveDown(deck, 53, 1);
  d = moveDown(d, 54, 2);
  d = tripleCut(d);
  return countCut(d, Math.min(d[d.length - 1], 53));
}

function solitaireStream(key, length) {
  let deck = solitaireDeck(key);
  const out = [];
  while (out.length < length) {
    deck = solitaireRound(deck);
    const top = Math.min(deck[0], 53);
    const card = deck[top];
    if (card < 53) out.push(((card - 1) % 26) + 1);
  }
  return out;
}

export const solitaire = {
  id: 'solitaire',
  name: 'Solitaire',
  aka: ['Pontifex'],
  category: 'Machine',
  era: 'Contemporary',
  year: '1999',
  inventor: 'Bruce Schneier',
  strength: 'moderate',
  summary: 'A keystream generated by shuffling a deck of cards by hand.',
  detail:
    'Written for Neal Stephenson\'s Cryptonomicon, where characters need strong cryptography with nothing incriminating to carry — a deck of cards is not evidence. The deck order is the key; each round of cuts and moves emits one keystream letter, which is added to the plaintext as in Vigenère. A bias in the keystream was later found, so it is not the equal of a computer cipher, but it remains the most serious hand cipher ever published.',
  keys: [{ name: 'key', label: 'Deck key', type: 'text', default: 'CRYPTONOMICON', help: 'Letters that set the initial deck order.' }],
  sample: 'AAAAAAAAAA',
  encode: (text, k, o) => solitaireRun(text, k, o, 1),
  decode: (text, k, o) => solitaireRun(text, k, o, -1),
};

function solitaireRun(text, k, opts, direction) {
  const letters = onlyLetters(text);
  const stream = solitaireStream(k.key || '', letters.length);
  return mapLetters(text, (v, i) => v + direction * stream[i], opts);
}

export default [xorCipher, oneTimePad, rc4, chacha20, aesGcm, sha256, solitaire];
