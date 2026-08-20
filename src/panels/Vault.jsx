/**
 * Vault — where keys live between sessions, optionally under a passphrase.
 *
 * Locking is real: with a passphrase set, what sits in local storage is an
 * AES-GCM blob, and the only way back in is the passphrase.
 */
import React, { useMemo, useState } from 'react';
import { Pane, Chip, Empty } from '../components/controls.jsx';
import * as vaultLib from '../lib/vault.js';
import { findCipher, allCiphers, defaultKeys } from '../lib/ciphers/index.js';

export default function Vault({ vault, setVault, locked, encrypted, onLock, onUnlock, onRemovePassphrase, onUse }) {
  const [query, setQuery] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);

  const entries = useMemo(() => vaultLib.search(vault, query), [vault, query]);

  if (locked) {
    return (
      <div className="split split--halves">
        <section className="pane">
          <div className="pane__body">
            <div className="card" style={{ maxWidth: 420, margin: '40px auto' }}>
              <div className="pane__title">Vault locked</div>
              <p className="hint" style={{ margin: '8px 0 12px' }}>
                The stored keys are encrypted with AES-256-GCM under a PBKDF2-stretched passphrase. There is no recovery
                path — that is the point of a vault.
              </p>
              <div className="field">
                <label className="label" htmlFor="vault-pass">
                  Passphrase
                </label>
                <input
                  id="vault-pass"
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onUnlock(passphrase).catch((err) => setError(err.message));
                  }}
                />
              </div>
              {error ? <div className="notice notice--error" style={{ marginTop: 10 }}>{error}</div> : null}
              <div className="row row--end" style={{ marginTop: 12 }}>
                <button
                  className="btn btn--primary"
                  onClick={() => {
                    setError(null);
                    onUnlock(passphrase).catch((err) => setError(err.message));
                  }}
                >
                  Unlock
                </button>
              </div>
            </div>
          </div>
        </section>
        <section className="pane" />
      </div>
    );
  }

  const save = (entry) => {
    setVault(vaultLib.upsert(vault, entry));
    setEditing(null);
  };

  return (
    <div className="split split--wide">
      <Pane title="Vault">
        <div className="stack">
          <input
            type="text"
            placeholder="Search keys…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
          />
          <div className="card">
            <span className="pane__title">Protection</span>
            <div className="hint" style={{ margin: '6px 0 10px' }}>
              {encrypted
                ? 'Keys are encrypted at rest in this browser.'
                : 'Keys are stored in plain local storage on this machine.'}
            </div>
            {encrypted ? (
              <div className="row">
                <button className="btn btn--sm" onClick={() => onLock(null)}>
                  Lock now
                </button>
                <button className="btn btn--sm btn--ghost" onClick={() => onRemovePassphrase()}>
                  Remove passphrase
                </button>
              </div>
            ) : (
              <SetPassphrase onSet={onLock} />
            )}
          </div>

          <div className="card">
            <span className="pane__title">Transfer</span>
            <div className="row" style={{ marginTop: 8 }}>
              <button
                className="btn btn--sm"
                onClick={() => {
                  const blob = new Blob([vaultLib.exportJSON(vault)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'cipherworks-vault.json';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Export
              </button>
              <label className="btn btn--sm" style={{ cursor: 'pointer' }}>
                Import
                <input
                  type="file"
                  accept="application/json"
                  className="visually-hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      setVault(vaultLib.importJSON(vault, await file.text()));
                    } catch (err) {
                      setError(err.message);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {error ? <div className="notice notice--error" style={{ marginTop: 8 }}>{error}</div> : null}
          </div>
        </div>
      </Pane>

      <section className="pane pane--scroll">
        <header className="pane__head">
          <span className="pane__title">Stored keys</span>
          <Chip>{vault.entries.length}</Chip>
          <span className="spacer" />
          <button className="btn btn--sm" onClick={() => setEditing(vaultLib.newEntry('caesar', { shift: 3 }, 'New key'))}>
            Add key
          </button>
        </header>
        <div className="pane__body">
          {editing ? <EntryForm entry={editing} onSave={save} onCancel={() => setEditing(null)} /> : null}
          <div className="stack stack--tight">
            {entries.map((entry) => {
              const cipher = findCipher(entry.cipherId);
              return (
                <div className="card" key={entry.id}>
                  <div className="row">
                    <strong style={{ color: 'var(--ink-100)' }}>{entry.label}</strong>
                    <Chip tone="cyan">{cipher?.name || entry.cipherId}</Chip>
                    {entry.tags?.map((t) => (
                      <Chip key={t}>{t}</Chip>
                    ))}
                    <span className="spacer" style={{ flex: 1 }} />
                    <button className="btn btn--sm" onClick={() => onUse(entry)}>
                      Use
                    </button>
                    <button className="btn btn--sm btn--ghost" onClick={() => setEditing(entry)}>
                      Edit
                    </button>
                    <button className="btn btn--sm btn--danger" onClick={() => setVault(vaultLib.remove(vault, entry.id))}>
                      Delete
                    </button>
                  </div>
                  <div className="mono hint" style={{ marginTop: 6, wordBreak: 'break-word' }}>
                    {Object.entries(entry.keys || {})
                      .map(([k, v]) => `${k}=${v === '' ? '∅' : v}`)
                      .join('   ')}
                  </div>
                  {entry.notes ? <div className="hint" style={{ marginTop: 6 }}>{entry.notes}</div> : null}
                  <div className="hint mono" style={{ marginTop: 6, fontSize: 10.5 }}>
                    added {entry.created}
                    {entry.used ? ` · last used ${entry.used}` : ''}
                  </div>
                </div>
              );
            })}
            {!entries.length ? (
              <Empty glyph="🗝">
                No keys stored. Save one from the Workbench, or add it here by hand.
              </Empty>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}

function SetPassphrase({ onSet }) {
  const [value, setValue] = useState('');
  const [confirm, setConfirm] = useState('');
  const mismatch = confirm.length > 0 && value !== confirm;
  return (
    <div className="stack stack--tight">
      <input type="password" placeholder="New passphrase" value={value} onChange={(e) => setValue(e.target.value)} />
      <input type="password" placeholder="Confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      {mismatch ? <div className="hint" style={{ color: 'var(--red)' }}>Passphrases do not match.</div> : null}
      <button className="btn btn--sm btn--primary" disabled={!value || mismatch} onClick={() => onSet(value)}>
        Encrypt vault
      </button>
    </div>
  );
}

function EntryForm({ entry, onSave, onCancel }) {
  const [draft, setDraft] = useState(entry);
  const cipher = findCipher(draft.cipherId);
  return (
    <div className="card" style={{ marginBottom: 14, borderColor: 'var(--amber-dim)' }}>
      <div className="stack stack--tight">
        <div className="row" style={{ gap: 10 }}>
          <div className="field grow">
            <label className="label">Label</label>
            <input type="text" value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
          </div>
          <div className="field grow">
            <label className="label">Cipher</label>
            <select
              value={draft.cipherId}
              onChange={(e) => {
                const next = findCipher(e.target.value);
                setDraft({ ...draft, cipherId: e.target.value, keys: defaultKeys(next) });
              }}
            >
              {allCiphers().map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field grow">
            <label className="label">Tags</label>
            <input
              type="text"
              value={(draft.tags || []).join(', ')}
              onChange={(e) => setDraft({ ...draft, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
            />
          </div>
        </div>
        <div className="field">
          <label className="label">Key values</label>
          <div className="stack stack--tight">
            {(cipher?.keys || []).map((spec) => (
              <div className="row" key={spec.name} style={{ gap: 8, flexWrap: 'nowrap' }}>
                <span className="hint" style={{ width: 120 }}>{spec.label}</span>
                <input
                  type="text"
                  value={draft.keys?.[spec.name] ?? ''}
                  onChange={(e) => setDraft({ ...draft, keys: { ...draft.keys, [spec.name]: e.target.value } })}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="field">
          <label className="label">Notes</label>
          <textarea rows={2} value={draft.notes || ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </div>
        <div className="row row--end">
          <button className="btn btn--sm btn--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn--sm btn--primary" onClick={() => onSave(draft)}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
