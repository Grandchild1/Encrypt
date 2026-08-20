/**
 * The key vault: where the keys live between sessions.
 *
 * Keys are the part of a cipher worth protecting, so the vault can be locked
 * with a passphrase. Locked means the stored blob really is encrypted —
 * AES-GCM under a PBKDF2-stretched passphrase — not merely hidden from the
 * UI. The passphrase is never written anywhere; lose it and the entries are
 * gone, which is the point.
 */
import { uid, timestamp, textToBytes, bytesToText, bytesToBase64, base64ToBytes } from './support.js';

const STORAGE_KEY = 'cipherworks.vault.v1';
const PBKDF2_ROUNDS = 250000;

const storage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export const emptyVault = () => ({ version: 1, entries: [], updated: null });

export function newEntry(cipherId, keys, label = '') {
  return {
    id: uid('key'),
    label: label || 'Untitled key',
    cipherId,
    keys: { ...keys },
    notes: '',
    tags: [],
    favorite: false,
    created: timestamp(),
    used: null,
  };
}

/* ------------------------------ storage --------------------------------- */

/** Reads the raw record: either a plain vault or an encrypted envelope. */
export function readRaw() {
  const store = storage();
  if (!store) return { kind: 'plain', vault: emptyVault() };
  const text = store.getItem(STORAGE_KEY);
  if (!text) return { kind: 'plain', vault: emptyVault() };
  try {
    const parsed = JSON.parse(text);
    if (parsed?.encrypted) return { kind: 'encrypted', envelope: parsed };
    return { kind: 'plain', vault: { ...emptyVault(), ...parsed } };
  } catch {
    return { kind: 'plain', vault: emptyVault(), error: 'Stored vault was unreadable and has been reset.' };
  }
}

export const isEncrypted = () => readRaw().kind === 'encrypted';

export function savePlain(vault) {
  const store = storage();
  if (!store) return;
  store.setItem(STORAGE_KEY, JSON.stringify({ ...vault, updated: timestamp() }));
}

async function deriveKey(passphrase, salt) {
  const base = await crypto.subtle.importKey('raw', textToBytes(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ROUNDS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function saveEncrypted(vault, passphrase) {
  const store = storage();
  if (!store) return;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const body = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    textToBytes(JSON.stringify({ ...vault, updated: timestamp() })),
  );
  store.setItem(
    STORAGE_KEY,
    JSON.stringify({
      encrypted: true,
      rounds: PBKDF2_ROUNDS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      body: bytesToBase64(new Uint8Array(body)),
      updated: timestamp(),
    }),
  );
}

export async function unlock(passphrase) {
  const raw = readRaw();
  if (raw.kind !== 'encrypted') return raw.vault;
  const { salt, iv, body } = raw.envelope;
  const key = await deriveKey(passphrase, base64ToBytes(salt));
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(iv) },
      key,
      base64ToBytes(body),
    );
    return { ...emptyVault(), ...JSON.parse(bytesToText(new Uint8Array(plain))) };
  } catch {
    throw new Error('Wrong passphrase.');
  }
}

/** Drops the passphrase: re-saves the current vault in the clear. */
export async function removePassphrase(vault) {
  savePlain(vault);
}

export function clearVault() {
  storage()?.removeItem(STORAGE_KEY);
}

/* ------------------------------ operations ------------------------------ */

export const upsert = (vault, entry) => {
  const entries = [...vault.entries];
  const index = entries.findIndex((e) => e.id === entry.id);
  if (index === -1) entries.unshift(entry);
  else entries[index] = entry;
  return { ...vault, entries };
};

export const remove = (vault, id) => ({ ...vault, entries: vault.entries.filter((e) => e.id !== id) });

export const touch = (vault, id) => ({
  ...vault,
  entries: vault.entries.map((e) => (e.id === id ? { ...e, used: timestamp() } : e)),
});

export function search(vault, query, cipherId = null) {
  const q = (query || '').trim().toLowerCase();
  return vault.entries.filter((entry) => {
    if (cipherId && entry.cipherId !== cipherId) return false;
    if (!q) return true;
    return [entry.label, entry.notes, entry.cipherId, ...(entry.tags || []), ...Object.values(entry.keys || {})]
      .filter((v) => v !== undefined && v !== null)
      .some((v) => String(v).toLowerCase().includes(q));
  });
}

export const exportJSON = (vault) => JSON.stringify({ ...vault, exported: timestamp() }, null, 2);

export function importJSON(vault, text, { merge = true } = {}) {
  const parsed = JSON.parse(text);
  const incoming = Array.isArray(parsed) ? parsed : parsed.entries;
  if (!Array.isArray(incoming)) throw new Error('That file does not contain a vault.');
  const clean = incoming
    .filter((e) => e && e.cipherId)
    .map((e) => ({ ...newEntry(e.cipherId, e.keys || {}, e.label), ...e, id: e.id || uid('key') }));
  if (!merge) return { ...emptyVault(), entries: clean };
  const byId = new Map(vault.entries.map((e) => [e.id, e]));
  for (const entry of clean) byId.set(entry.id, entry);
  return { ...vault, entries: [...byId.values()] };
}
