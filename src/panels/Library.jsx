/**
 * Library — the reference shelf. Every cipher with its history, its key
 * specification, a worked example generated live, and an honest note on how it
 * breaks.
 */
import React, { useMemo, useState } from 'react';
import { Pane, Chip, Empty } from '../components/controls.jsx';
import { allCiphers, byCategory, search, findCipher, defaultKeys, run, STRENGTHS } from '../lib/ciphers/index.js';
import { SOLVERS, UNBREAKABLE, DECODERS } from '../lib/crack/index.js';

const strengthTone = { broken: 'red', weak: 'amber', moderate: 'cyan', strong: 'green' };

export default function Library({ onOpen, onCrackDemo }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(allCiphers()[0]?.id);
  const groups = useMemo(() => byCategory(search(query)), [query]);
  const cipher = findCipher(selected) || allCiphers()[0];

  return (
    <div className="split split--sidebar">
      <Pane title="Shelf" flush actions={<Chip>{allCiphers().length}</Chip>}>
        <div style={{ padding: '10px 12px' }}>
          <input
            type="text"
            placeholder="Search name, era, inventor…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
          />
        </div>
        <div className="list">
          {groups.map(({ category, ciphers }) => (
            <React.Fragment key={category}>
              <div className="list__group">{category}</div>
              {ciphers.map((c) => (
                <button key={c.id} className="list__item" aria-current={c.id === cipher?.id} onClick={() => setSelected(c.id)}>
                  {c.name}
                  <span className="spacer" />
                  <small>{c.year}</small>
                </button>
              ))}
            </React.Fragment>
          ))}
          {groups.length === 0 ? <Empty glyph="∅">Nothing matches “{query}”.</Empty> : null}
        </div>
      </Pane>

      {cipher ? <Entry cipher={cipher} onOpen={onOpen} onCrackDemo={onCrackDemo} /> : null}
    </div>
  );
}

function Entry({ cipher, onOpen, onCrackDemo }) {
  const [example, setExample] = useState(null);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const keys = defaultKeys(cipher);
      try {
        const encoded = await run(cipher, 'encode', cipher.sample, keys, {});
        const decoded = cipher.oneWay ? null : await run(cipher, 'decode', encoded, keys, {});
        if (!cancelled) setExample({ keys, encoded, decoded });
      } catch (err) {
        if (!cancelled) setExample({ keys, error: err.message });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cipher]);

  const attack = SOLVERS[cipher.id];
  const unbreakable = UNBREAKABLE[cipher.id];
  const decoder = DECODERS.includes(cipher.id);

  return (
    <section className="pane pane--scroll">
      <header className="pane__head">
        <span className="pane__title">{cipher.name}</span>
        <Chip tone={strengthTone[cipher.strength]}>{STRENGTHS[cipher.strength]?.label}</Chip>
        <span className="spacer" />
        <button className="btn btn--sm btn--primary" onClick={() => onOpen(cipher.id)}>
          Open in Workbench
        </button>
      </header>

      <div className="pane__body">
        <div className="stack">
          {cipher.aka?.length ? <div className="hint">Also known as {cipher.aka.join(', ')}.</div> : null}

          <dl className="kv">
            <dt>Category</dt>
            <dd>{cipher.category}</dd>
            <dt>First seen</dt>
            <dd>
              {cipher.year} · {cipher.era}
            </dd>
            <dt>Attributed to</dt>
            <dd>{cipher.inventor}</dd>
            <dt>Key</dt>
            <dd>
              {cipher.keys?.length
                ? cipher.keys.map((k) => k.label).join(', ')
                : 'None — the method itself is the secret'}
            </dd>
          </dl>

          <div className="prose">
            <p>
              <strong>{cipher.summary}</strong>
            </p>
            <p>{cipher.detail}</p>
          </div>

          <div className="card">
            <span className="pane__title">Worked example</span>
            {example ? (
              example.error ? (
                <div className="notice notice--error" style={{ marginTop: 8 }}>
                  {example.error}
                </div>
              ) : (
                <div className="stack stack--tight" style={{ marginTop: 8 }}>
                  <Line label="Plaintext" value={cipher.sample} />
                  {Object.entries(example.keys).length ? (
                    <Line
                      label="Key"
                      value={Object.entries(example.keys)
                        .map(([k, v]) => `${k}=${v === '' ? '∅' : v}`)
                        .join('  ')}
                    />
                  ) : null}
                  <Line label="Ciphertext" value={example.encoded} tone="amber" />
                  {example.decoded ? <Line label="Back again" value={example.decoded} tone="green" /> : null}
                </div>
              )
            ) : (
              <div className="hint">Running…</div>
            )}
          </div>

          <div className="card">
            <span className="pane__title">How it falls</span>
            <div className="stack stack--tight" style={{ marginTop: 8 }}>
              {unbreakable ? (
                <div className="notice notice--ok">{unbreakable}</div>
              ) : attack ? (
                <>
                  <div className="row">
                    <Chip tone="green">automated attack</Chip>
                    <span>{attack.label}</span>
                  </div>
                  <div className="hint">
                    Cost: {'▰'.repeat(attack.cost)}
                    {'▱'.repeat(4 - attack.cost)} — {attack.cost === 1 ? 'instant' : attack.cost === 2 ? 'a moment' : attack.cost === 3 ? 'seconds of search' : 'a heavy sweep, run it deliberately'}
                  </div>
                  <div className="row">
                    <button className="btn btn--sm" onClick={() => onCrackDemo(cipher)}>
                      Encipher the sample and crack it
                    </button>
                  </div>
                </>
              ) : decoder ? (
                <div className="hint">
                  This is an encoding, not a cipher: the cracker recognises it and simply decodes it.
                </div>
              ) : (
                <div className="hint">
                  No automated attack is wired up. Attack it by hand in the Workbench, or break it into stages in the
                  Forge and attack those.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const Line = ({ label, value, tone }) => (
  <div>
    <div className="label">{label}</div>
    <div
      className="mono"
      style={{
        fontSize: 12,
        wordBreak: 'break-word',
        color: tone === 'amber' ? 'var(--amber)' : tone === 'green' ? 'var(--green)' : 'var(--ink-100)',
      }}
    >
      {value}
    </div>
  </div>
);
