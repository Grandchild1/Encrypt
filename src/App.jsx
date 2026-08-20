/**
 * Cipherworks.
 *
 * Five rooms around one shelf of ciphers: the Workbench runs them, the Cracker
 * breaks them, the Library explains them, the Forge lets you build new ones out
 * of old ones, and the Vault keeps the keys.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import MacWindow from './components/macos-window.jsx';
import Workbench from './panels/Workbench.jsx';
import Cracker from './panels/Cracker.jsx';
import Library from './panels/Library.jsx';
import Forge from './panels/Forge.jsx';
import VaultPanel from './panels/Vault.jsx';
import { allCiphers, findCipher, defaultKeys, setCustomCiphers, run } from './lib/ciphers/index.js';
import { compile } from './lib/forge.js';
import * as vaultLib from './lib/vault.js';
import { profile } from './lib/analysis/index.js';

const TABS = [
  { id: 'workbench', label: 'Workbench', glyph: '⌨', description: 'Encode and decode with any cipher' },
  { id: 'cracker', label: 'Cracker', glyph: '⚡', description: 'Identify and break ciphertext' },
  { id: 'library', label: 'Library', glyph: '📚', description: 'Browse every cipher on the shelf' },
  { id: 'forge', label: 'Forge', glyph: '⚒', description: 'Build a cipher of your own' },
  { id: 'vault', label: 'Vault', glyph: '🗝', description: 'Stored keys' },
];

const CUSTOM_KEY = 'cipherworks.custom.v1';
const SESSION_KEY = 'cipherworks.session.v1';

const load = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode, quota — the app still works, it just will not remember */
  }
};

export default function App() {
  const [tab, setTab] = useState('workbench');
  const [customs, setCustoms] = useState(() => load(CUSTOM_KEY, []));
  const [session, setSession] = useState(() =>
    load(SESSION_KEY, {
      cipherId: 'vigenere',
      keys: defaultKeys(findCipher('vigenere')),
      input: 'ATTACK AT DAWN',
      direction: 'encode',
      preserveFormat: true,
      groupSize: 5,
    }),
  );
  const [crackText, setCrackText] = useState('');

  // Vault state: `locked` only means "encrypted and not yet opened".
  const initialRaw = useMemo(() => vaultLib.readRaw(), []);
  const [vault, setVault] = useState(initialRaw.kind === 'plain' ? initialRaw.vault : vaultLib.emptyVault());
  const [encrypted, setEncrypted] = useState(initialRaw.kind === 'encrypted');
  const [locked, setLocked] = useState(initialRaw.kind === 'encrypted');
  const [passphrase, setPassphrase] = useState(null);

  // Forged ciphers have to be registered before anything can look them up.
  useEffect(() => {
    setCustomCiphers(customs.map(compile));
    save(CUSTOM_KEY, customs);
  }, [customs]);

  useEffect(() => save(SESSION_KEY, session), [session]);

  // Persist the vault whenever it changes, in whichever form it is held.
  useEffect(() => {
    if (locked) return;
    if (encrypted && passphrase) vaultLib.saveEncrypted(vault, passphrase);
    else if (!encrypted) vaultLib.savePlain(vault);
  }, [vault, encrypted, passphrase, locked]);

  const openCipher = useCallback((cipherId, keys) => {
    const cipher = findCipher(cipherId);
    if (!cipher) return;
    setSession((s) => ({ ...s, cipherId, keys: { ...defaultKeys(cipher), ...(keys || {}) } }));
    setTab('workbench');
  }, []);

  const applyCandidate = useCallback(
    (candidate) => {
      openCipher(candidate.cipherId, candidate.keys);
      setSession((s) => ({ ...s, direction: 'decode', input: crackText }));
    },
    [crackText, openCipher],
  );

  const crackDemo = useCallback(async (cipher) => {
    const encoded = await run(cipher, 'encode', longSample(cipher.sample), defaultKeys(cipher), {});
    setCrackText(encoded);
    setTab('cracker');
  }, []);

  const stats = useMemo(() => profile(session.input), [session.input]);
  const activeCipher = findCipher(session.cipherId);

  return (
    <MacWindow
      title="Cipherworks"
      subtitle={`${allCiphers().length} ciphers`}
      badge={<span>{tab}</span>}
      tabs={TABS}
      active={tab}
      onSelect={setTab}
      status={
        <>
          <span>
            <b>{activeCipher?.name || '—'}</b> · {activeCipher?.category}
          </span>
          <span>
            in <b>{stats.length}</b> chars
          </span>
          <span>
            letters <b>{stats.letters}</b>
          </span>
          <span>
            IC <b>{stats.ic.toFixed(4)}</b>
          </span>
          <span>
            english <b>{stats.english}%</b>
          </span>
          <span className="spacer" />
          <span>
            vault <b>{vault.entries.length}</b>
            {encrypted ? (locked ? ' 🔒' : ' 🔓') : ''}
          </span>
          <span>
            forged <b>{customs.length}</b>
          </span>
        </>
      }
    >
      {tab === 'workbench' ? (
        <Workbench
          state={session}
          setState={setSession}
          vault={vault}
          onSaveKey={(entry) => setVault((v) => vaultLib.upsert(v, entry))}
          onSendToCracker={(text) => {
            setCrackText(text);
            setTab('cracker');
          }}
        />
      ) : null}

      {tab === 'cracker' ? (
        <Cracker text={crackText} setText={setCrackText} customDefs={customs} onApply={applyCandidate} />
      ) : null}

      {tab === 'library' ? <Library onOpen={openCipher} onCrackDemo={crackDemo} /> : null}

      {tab === 'forge' ? <Forge customs={customs} setCustoms={setCustoms} onOpen={openCipher} /> : null}

      {tab === 'vault' ? (
        <VaultPanel
          vault={vault}
          setVault={setVault}
          locked={locked}
          encrypted={encrypted}
          onLock={async (phrase) => {
            if (phrase) {
              setPassphrase(phrase);
              setEncrypted(true);
              await vaultLib.saveEncrypted(vault, phrase);
            } else {
              setLocked(true);
              setVault(vaultLib.emptyVault());
              setPassphrase(null);
            }
          }}
          onUnlock={async (phrase) => {
            const opened = await vaultLib.unlock(phrase);
            setVault(opened);
            setPassphrase(phrase);
            setLocked(false);
            setEncrypted(true);
          }}
          onRemovePassphrase={async () => {
            await vaultLib.removePassphrase(vault);
            setEncrypted(false);
            setPassphrase(null);
          }}
          onUse={(entry) => {
            setVault((v) => vaultLib.touch(v, entry.id));
            openCipher(entry.cipherId, entry.keys);
          }}
        />
      ) : null}
    </MacWindow>
  );
}

/** Solvers need a decent sample, so pad the library demo out to something real. */
function longSample(sample) {
  const filler =
    ' THE MEETING WILL TAKE PLACE AT THE OLD HARBOUR WAREHOUSE JUST AFTER MIDNIGHT BRING THE DOCUMENTS AND TELL NO ONE ELSE ABOUT THIS ARRANGEMENT WE CANNOT AFFORD ANOTHER MISTAKE LIKE THE ONE LAST WINTER';
  return `${sample}${filler}`;
}
