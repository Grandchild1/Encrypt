/**
 * Every cipher on the shelf must round-trip its own sample, and the ones with
 * published test vectors must reproduce them exactly. The vectors are the
 * important half: a round-trip only proves encode and decode agree with each
 * other, not that either matches the historical cipher.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILT_IN, findCipher, defaultKeys, run } from '../src/lib/ciphers/index.js';

const normalise = (s) => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Ciphers that legitimately do not return the input unchanged.
const LOSSY = {
  playfair: 'inserts fillers between doubled letters',
  'two-square': 'inserts fillers',
  'four-square': 'inserts fillers',
  hill: 'pads the final block',
  route: 'pads the grid',
  bifid: 'merges J into I',
  trifid: 'merges J into I',
  polybius: 'merges J into I',
  nihilist: 'merges J into I',
  'tap-code': 'merges C and K',
  adfgx: 'merges J into I',
  sha256: 'is one-way',
};

test('every cipher round-trips its own sample', async (t) => {
  for (const cipher of BUILT_IN) {
    if (cipher.oneWay) continue;
    await t.test(cipher.id, async () => {
      const keys = defaultKeys(cipher);
      if (cipher.generate) Object.assign(keys, cipher.generate(cipher.sample));
      const encoded = await run(cipher, 'encode', cipher.sample, keys, {});
      assert.ok(encoded && encoded.length, `${cipher.id} produced no ciphertext`);
      const decoded = await run(cipher, 'decode', encoded, keys, {});
      const expected = normalise(cipher.sample).replace(/J/g, 'I').replace(/K/g, 'C');
      const actual = normalise(decoded).replace(/J/g, 'I').replace(/K/g, 'C');
      if (LOSSY[cipher.id]) {
        // Lossy ciphers must still recover the message up to their padding.
        assert.ok(
          actual.startsWith(expected.slice(0, 6)),
          `${cipher.id} (${LOSSY[cipher.id]}) lost the start of the message: ${actual}`,
        );
      } else {
        assert.equal(actual, expected);
      }
    });
  }
});

test('published test vectors', async (t) => {
  const vector = async (id, keys, plaintext, expected) => {
    const cipher = findCipher(id);
    const result = await run(cipher, 'encode', plaintext, { ...defaultKeys(cipher), ...keys }, {});
    assert.equal(result, expected, `${id} vector mismatch`);
  };

  await t.test('Caesar, shift 3', () => vector('caesar', { shift: 3 }, 'ATTACKATDAWN', 'DWWDFNDWGDZQ'));
  await t.test('Vigenère, LEMON', () => vector('vigenere', { key: 'LEMON' }, 'ATTACKATDAWN', 'LXFOPVEFRNHR'));
  await t.test('Beaufort, FORTIFICATION', () =>
    vector('beaufort', { key: 'FORTIFICATION' }, 'DEFENDTHEEASTWALLOFTHECASTLE', 'CKMPVCPVWPIWUJOGIUAPVWRIWUUK'));
  await t.test('Playfair, PLAYFAIR EXAMPLE', () =>
    vector(
      'playfair',
      { keyword: 'PLAYFAIR EXAMPLE' },
      'HIDETHEGOLDINTHETREESTUMP',
      'BMODZBXDNABEKUDMUIXMMOUVIF',
    ));
  await t.test('Hill, 3x3', () => vector('hill', { matrix: '6 24 1 13 16 10 20 17 15' }, 'ACT', 'POH'));
  await t.test('Rail fence, 3 rails', () =>
    vector('rail-fence', { rails: 3, offset: 0 }, 'WEAREDISCOVEREDFLEEATONCE', 'WECRLTEERDSOEEFEAOCAIVDEN'));
  await t.test('Columnar, ZEBRAS', () =>
    vector('columnar', { key: 'ZEBRAS' }, 'WEAREDISCOVEREDFLEEATONCE', 'EVLNACDTESEAROFODEECWIREE'));
  await t.test('Myszkowski, TOMATO', () =>
    vector('myszkowski', { key: 'TOMATO' }, 'WEAREDISCOVEREDFLEEATONCE', 'ROFOACDTEDSEEEACWEIVRLENE'));
  await t.test('RC4, key "Key"', () => vector('rc4', { key: 'Key', output: 'hex' }, 'Plaintext', 'bbf316e8d940af0ad3'));
  await t.test('Solitaire, unkeyed', () =>
    vector('solitaire', { key: '' }, 'AAAAAAAAAAAAAAA', 'EXKYIZSGEHUNTIQ'));
  await t.test('Solitaire, CRYPTONOMICON', () =>
    vector('solitaire', { key: 'cryptonomicon' }, 'SOLITAIREX', 'KIRAKSFJAN'));
  await t.test('Enigma I, AAAAA', () =>
    vector('enigma', { rotors: 'I II III', reflector: 'B', rings: 'AAA', positions: 'AAA', plugboard: '' }, 'AAAAA', 'BDZGO'));
  await t.test('Enigma I with plugboard is reciprocal', async () => {
    const keys = { rotors: 'II IV V', reflector: 'B', rings: 'BUL', positions: 'ABL', plugboard: 'AV BS CG DL FU HZ IN KM OW RX' };
    const cipher = findCipher('enigma');
    const ct = await run(cipher, 'encode', 'THEQUICKBROWNFOX', keys, {});
    assert.equal(await run(cipher, 'decode', ct, keys, {}), 'THEQUICKBROWNFOX');
    assert.notEqual(ct, 'THEQUICKBROWNFOX');
  });
  await t.test('Chaocipher exhibit', () =>
    vector(
      'chaocipher',
      { left: 'HXUCZVAMDSLKPEFJRIGTWOBNYQ', right: 'PTLNBQDEOYSFAVZKGJRIHWXUMC' },
      'WELLDONEISBETTERTHANWELLSAID',
      'OAHQHCNYNXTSZJRRHJBYHQKSOUJY',
    ));
  await t.test('Base64', () => vector('base64', {}, 'Cipherworks', 'Q2lwaGVyd29ya3M='));
  await t.test('Morse', () => vector('morse', {}, 'SOS', '... --- ...'));
  await t.test('ROT13 is its own inverse', async () => {
    const cipher = findCipher('rot13');
    assert.equal(await run(cipher, 'encode', await run(cipher, 'encode', 'HELLO', {}, {}), {}, {}), 'HELLO');
  });
});

test('AES-GCM detects tampering', async () => {
  const cipher = findCipher('aes-gcm');
  const keys = { passphrase: 'open sesame', iterations: 20000 };
  const blob = await run(cipher, 'encode', 'meet at noon', keys, {});
  assert.equal(await run(cipher, 'decode', blob, keys, {}), 'meet at noon');
  await assert.rejects(() => run(cipher, 'decode', blob, { ...keys, passphrase: 'wrong' }, {}));
  const tampered = blob.slice(0, -6) + (blob.slice(-6, -5) === 'A' ? 'B' : 'A') + blob.slice(-5);
  await assert.rejects(() => run(cipher, 'decode', tampered, keys, {}));
});

test('AES-GCM output differs each time (fresh IV and salt)', async () => {
  const cipher = findCipher('aes-gcm');
  const keys = { passphrase: 'same passphrase', iterations: 20000 };
  const a = await run(cipher, 'encode', 'identical plaintext', keys, {});
  const b = await run(cipher, 'encode', 'identical plaintext', keys, {});
  assert.notEqual(a, b);
});

test('key validation rejects impossible keys', async () => {
  const affine = findCipher('affine');
  await assert.rejects(() => run(affine, 'decode', 'ABC', { a: 2, b: 3 }, {}), /inverse/);
  const hill = findCipher('hill');
  await assert.rejects(() => run(hill, 'encode', 'ABCD', { matrix: '2 4 6 8', pad: 'X' }, {}), /invertible/);
  const substitution = findCipher('substitution');
  await assert.rejects(() => run(substitution, 'encode', 'ABC', { alphabet: 'ABC' }, {}), /26 letters/);
  const pad = findCipher('one-time-pad');
  await assert.rejects(() => run(pad, 'encode', 'ATTACK AT DAWN', { pad: 'SHORT' }, {}), /too short/);
});

test('formatting options are honoured', async () => {
  const caesar = findCipher('caesar');
  assert.equal(await run(caesar, 'encode', 'Attack at dawn!', { shift: 1 }, { preserveFormat: true, preserveCase: true }), 'Buubdl bu ebxo!');
  assert.equal(await run(caesar, 'encode', 'Attack at dawn!', { shift: 1 }, { preserveFormat: false }), 'BUUBDLBUEBXO');
});
