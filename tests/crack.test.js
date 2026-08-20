/**
 * The cracking tests encipher a known plaintext, throw the result at the
 * solvers, and insist the plaintext comes back. They are the tests that would
 * actually catch a regression in the statistics, so they use several different
 * plaintexts and keys rather than one lucky sample.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findCipher, defaultKeys, run } from '../src/lib/ciphers/index.js';
import { autoCrack, crack, identify } from '../src/lib/crack/index.js';
import { englishScore, indexOfCoincidence, quadgramScore } from '../src/lib/analysis/index.js';

const MESSAGES = [
  'THE MEETING WILL TAKE PLACE AT THE OLD HARBOUR WAREHOUSE JUST AFTER MIDNIGHT BRING THE DOCUMENTS AND TELL NO ONE ELSE ABOUT THIS ARRANGEMENT WE CANNOT AFFORD ANOTHER MISTAKE LIKE THE ONE LAST WINTER',
  'ALL SHIPPING IN THE NORTHERN CHANNEL SHOULD BE WARNED THAT THE WEATHER IS TURNING AND THE CROSSING WILL BE CLOSED FOR AT LEAST THREE DAYS STARTING TOMORROW MORNING WITHOUT FURTHER NOTICE',
];

const enc = async (id, keys, text) => {
  const cipher = findCipher(id);
  return run(cipher, 'encode', text, { ...defaultKeys(cipher), ...keys }, {});
};

const contains = (plaintext, message) => {
  const a = plaintext.toUpperCase().replace(/[^A-Z]/g, '');
  const b = message.toUpperCase().replace(/[^A-Z]/g, '');
  return a.includes(b.slice(0, 24));
};

test('analysis separates English from noise', () => {
  assert.ok(englishScore(MESSAGES[0]) > 85);
  assert.ok(englishScore('XKQPZJWVMBHGYUFCLDNRTSAEIOXKQPZJWVMBHGYUFCLD') < 20);
  assert.ok(indexOfCoincidence(MESSAGES[0]) > 0.06);
  assert.ok(quadgramScore(MESSAGES[0]) > quadgramScore('QQQQZZZZXXXXJJJJQQQQZZZZ'));
});

test('automatic cracking recovers the plaintext', async (t) => {
  const cases = [
    ['caesar', { shift: 11 }],
    ['atbash', {}],
    ['affine', { a: 7, b: 12 }],
    ['keyword', { keyword: 'MOUNTAIN' }],
    ['substitution', { alphabet: 'QWERTYUIOPASDFGHJKLZXCVBNM' }],
    ['vigenere', { key: 'MOUNTAIN' }],
    ['beaufort', { key: 'FORTIFY' }],
    ['variant-beaufort', { key: 'SHADOW' }],
    ['gronsfeld', { key: '31415' }],
    ['porta', { key: 'CHAOS' }],
    ['autokey', { key: 'QUEEN', mode: 'plaintext' }],
    ['columnar', { key: 'ZEBRAS' }],
    ['rail-fence', { rails: 4, offset: 0 }],
    ['scytale', { diameter: 7 }],
    ['xor', { key: 'ICE', output: 'hex' }],
    ['base64', {}],
    ['hex', { sep: '' }],
    ['binary', { sep: ' ' }],
    ['morse', {}],
    ['a1z26', { sep: '-' }],
  ];

  for (const [id, keys] of cases) {
    await t.test(id, async () => {
      const message = MESSAGES[id.length % MESSAGES.length];
      const ciphertext = await enc(id, keys, message);
      const { candidates } = await autoCrack(ciphertext);
      assert.ok(candidates.length, `${id}: no candidates at all`);
      const hit = candidates.find((c) => contains(c.plaintext, message));
      assert.ok(hit, `${id}: plaintext not among candidates. Best was: ${candidates[0]?.plaintext?.slice(0, 60)}`);
      assert.ok(candidates.indexOf(hit) < 3, `${id}: correct plaintext ranked ${candidates.indexOf(hit) + 1}`);
    });
  }
});

test('targeted attacks recover their keys', async (t) => {
  await t.test('caesar reports the exact shift', async () => {
    const ct = await enc('caesar', { shift: 19 }, MESSAGES[0]);
    const { candidates } = await crack('caesar', ct);
    assert.equal(Number(candidates[0].keys.shift), 19);
  });

  await t.test('vigenere reports the exact key', async () => {
    const ct = await enc('vigenere', { key: 'ORCHID' }, MESSAGES[0]);
    const { candidates } = await crack('vigenere', ct);
    assert.equal(candidates[0].keys.key, 'ORCHID');
  });

  await t.test('xor reports the exact key', async () => {
    const ct = await enc('xor', { key: 'SUBMARINE', output: 'hex' }, MESSAGES[1]);
    const { candidates } = await crack('xor', ct);
    assert.equal(candidates[0].keys.key, 'SUBMARINE');
  });

  await t.test('playfair recovers a readable plaintext', async () => {
    const message = `${MESSAGES[0]} ${MESSAGES[1]}`;
    const ct = await enc('playfair', { keyword: 'LANTERN' }, message);
    const { candidates } = await crack('playfair', ct, { restarts: 3 });
    assert.ok(candidates[0].score > 75, `playfair scored only ${candidates[0]?.score}`);
  });

  await t.test('hill 2x2 falls to exhaustion', async () => {
    const ct = await enc('hill', { matrix: '3 3 2 5' }, MESSAGES[0]);
    const { candidates } = await crack('hill', ct);
    assert.ok(contains(candidates[0].plaintext, MESSAGES[0]));
  });

  await t.test('enigma without a plugboard falls to a rotor sweep', async () => {
    const keys = { rotors: 'I II III', reflector: 'B', rings: 'AAA', positions: 'FQR', plugboard: '' };
    const ct = await enc('enigma', keys, MESSAGES[0]);
    const { candidates } = await crack('enigma', ct, { rotorSet: ['I', 'II', 'III'], top: 4 });
    assert.ok(candidates.length, 'enigma sweep produced nothing');
    assert.ok(candidates[0].score > 60, `enigma best score was ${candidates[0]?.score}`);
  });
});

test('unbreakable ciphers are reported honestly', async () => {
  const ct = await enc('one-time-pad', { pad: 'QWERTYUIOPASDFGHJKLZXCVBNMQWERTYUIOPASDFGHJKLZXCVBNM' }, 'ATTACK AT DAWN');
  const result = await crack('one-time-pad', ct);
  assert.equal(result.candidates.length, 0);
  assert.match(result.message, /one-time pad/i);

  const aes = await crack('aes-gcm', 'AQAD0JCII');
  assert.match(aes.message, /no known practical attack/i);
});

test('identification names the family', async (t) => {
  const expect = async (id, keys, wanted) => {
    const ct = await enc(id, keys, MESSAGES[0]);
    const guesses = identify(ct);
    const rank = guesses.findIndex((g) => wanted.includes(g.cipherId));
    assert.ok(rank >= 0 && rank < 3, `${id}: expected one of ${wanted} in the top three, got ${guesses.slice(0, 3).map((g) => g.cipherId)}`);
  };

  await t.test('monoalphabetic', () => expect('substitution', { alphabet: 'QWERTYUIOPASDFGHJKLZXCVBNM' }, ['substitution', 'caesar']));
  await t.test('polyalphabetic', () => expect('vigenere', { key: 'ORCHID' }, ['vigenere', 'beaufort']));
  await t.test('transposition', () => expect('columnar', { key: 'ZEBRAS' }, ['columnar', 'rail-fence']));
  await t.test('encoding', () => expect('base64', {}, ['base64']));
  await t.test('plaintext', () => {
    assert.equal(identify(MESSAGES[0])[0].cipherId, 'plaintext');
  });
});
