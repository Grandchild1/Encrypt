/**
 * The Forge builds ciphers out of ciphers, and the Vault has to keep keys
 * safely across a lock and unlock. Both are stateful in ways the cipher tests
 * are not, so they get their own file — including a fake localStorage, since
 * the vault is written against the browser API.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const { TEMPLATES, newCustom, compile, selfTest } = await import('../src/lib/forge.js');
const vaultLib = await import('../src/lib/vault.js');
const { setCustomCiphers, findCipher, run } = await import('../src/lib/ciphers/index.js');

test('every template round-trips except the deliberately blank one', async (t) => {
  for (const template of TEMPLATES) {
    await t.test(template.id, async () => {
      const result = await selfTest(newCustom(template.id));
      if (template.id === 'blank') {
        assert.equal(result.ok, false);
        assert.match(result.note, /no stages/);
      } else {
        assert.ok(result.ok, `${template.id}: ${result.note}`);
        assert.ok(result.lossless, `${template.id} did not round-trip: ${result.note}`);
      }
    });
  }
});

test('parameters flow through to every stage that references them', async () => {
  const def = {
    ...newCustom('substitute-then-transpose'),
    params: [{ name: 'shared', label: 'Shared key', type: 'text', default: 'ORCHID' }],
    stages: [
      { cipherId: 'keyword', keys: { keyword: '$shared' } },
      { cipherId: 'columnar', keys: { key: '$shared', pad: false } },
    ],
  };
  const cipher = compile(def);
  const withDefault = await cipher.encode('ATTACK AT DAWN', {});
  const withOverride = await cipher.encode('ATTACK AT DAWN', { shared: 'LANTERN' });
  assert.notEqual(withDefault, withOverride, 'changing the parameter changed nothing');
  assert.equal(await cipher.decode(withOverride, { shared: 'LANTERN' }), 'ATTACKATDAWN');
});

test('a forged cipher joins the shelf and runs like a built-in', async () => {
  const def = newCustom('vigenere-fence');
  setCustomCiphers([compile(def)]);
  const cipher = findCipher(def.id);
  assert.ok(cipher, 'forged cipher not found in the registry');
  assert.equal(cipher.category, 'Custom');
  const encoded = await run(cipher, 'encode', 'ATTACK AT DAWN', { key: 'ORCHID', rails: 4 }, {});
  assert.equal(await run(cipher, 'decode', encoded, { key: 'ORCHID', rails: 4 }, {}), 'ATTACKATDAWN');
  setCustomCiphers([]);
});

test('a stage that cannot run reports which stage it was', async () => {
  const cipher = compile({
    id: 'broken',
    name: 'Broken',
    params: [],
    stages: [{ cipherId: 'hill', keys: { matrix: '2 4 6 8', pad: 'X' } }],
  });
  await assert.rejects(() => cipher.encode('ATTACK', {}), /Hill/);
});

test('vault stores, finds and removes keys', () => {
  let vault = vaultLib.emptyVault();
  vault = vaultLib.upsert(vault, vaultLib.newEntry('vigenere', { key: 'MOUNTAIN' }, 'Field key'));
  vault = vaultLib.upsert(vault, vaultLib.newEntry('caesar', { shift: 7 }, 'Practice'));
  assert.equal(vault.entries.length, 2);
  assert.equal(vaultLib.search(vault, 'mountain').length, 1);
  assert.equal(vaultLib.search(vault, '', 'caesar').length, 1);
  const id = vault.entries[0].id;
  vault = vaultLib.touch(vault, id);
  assert.ok(vault.entries.find((e) => e.id === id).used);
  vault = vaultLib.remove(vault, id);
  assert.equal(vault.entries.length, 1);
});

test('vault survives export and import', () => {
  let vault = vaultLib.emptyVault();
  vault = vaultLib.upsert(vault, vaultLib.newEntry('playfair', { keyword: 'LANTERN' }, 'Playfair'));
  const restored = vaultLib.importJSON(vaultLib.emptyVault(), vaultLib.exportJSON(vault));
  assert.equal(restored.entries.length, 1);
  assert.equal(restored.entries[0].keys.keyword, 'LANTERN');
  assert.throws(() => vaultLib.importJSON(vault, '{"nope":true}'), /does not contain a vault/);
});

test('an encrypted vault really is encrypted, and needs the passphrase', async () => {
  store.clear();
  let vault = vaultLib.emptyVault();
  vault = vaultLib.upsert(vault, vaultLib.newEntry('vigenere', { key: 'TOPSECRETKEY' }, 'Sensitive'));
  await vaultLib.saveEncrypted(vault, 'open sesame');

  const raw = store.get('cipherworks.vault.v1');
  assert.ok(!raw.includes('TOPSECRETKEY'), 'the key material is sitting in storage in the clear');
  assert.equal(vaultLib.readRaw().kind, 'encrypted');
  assert.equal(vaultLib.isEncrypted(), true);

  const opened = await vaultLib.unlock('open sesame');
  assert.equal(opened.entries[0].keys.key, 'TOPSECRETKEY');
  await assert.rejects(() => vaultLib.unlock('wrong passphrase'), /Wrong passphrase/);

  await vaultLib.removePassphrase(opened);
  assert.equal(vaultLib.isEncrypted(), false);
  store.clear();
});
