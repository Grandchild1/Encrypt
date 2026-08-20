/**
 * Workbench — pick a cipher, set its keys, watch text go in one side and come
 * out the other. Everything recomputes as you type, because the fastest way to
 * understand a cipher is to see it react.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pane, Chip, KeyPanel, Stat } from '../components/controls.jsx';
import { allCiphers, byCategory, findCipher, defaultKeys, run, STRENGTHS } from '../lib/ciphers/index.js';
import { group, formatMs } from '../lib/support.js';
import { profile, letterFrequencies } from '../lib/analysis/index.js';
import { newEntry } from '../lib/vault.js';

const strengthTone = { broken: 'red', weak: 'amber', moderate: 'cyan', strong: 'green' };

export default function Workbench({ state, setState, onSaveKey, onSendToCracker, vault }) {
  const { cipherId, keys, input, direction, preserveFormat, groupSize } = state;
  const cipher = findCipher(cipherId) || allCiphers()[0];
  const [output, setOutput] = useState('');
  const [error, setError] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    let cancelled = false;
    const started = performance.now();
    (async () => {
      try {
        const result = await run(cipher, direction, input, keys, { preserveFormat, preserveCase: preserveFormat });
        if (cancelled) return;
        setOutput(groupSize > 0 && !preserveFormat ? group(result, groupSize) : result);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setOutput('');
        setError(err.message);
      } finally {
        if (!cancelled) setElapsed(performance.now() - started);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [cipher, direction, input, keys, preserveFormat, groupSize]);

  const groups = useMemo(() => {
    const list = allCiphers().filter((c) => {
      const q = filter.trim().toLowerCase();
      if (!q) return true;
      return [c.name, c.category, ...(c.aka || [])].join(' ').toLowerCase().includes(q);
    });
    return byCategory(list);
  }, [filter]);

  const stats = useMemo(() => profile(output || input), [output, input]);
  const savedKeys = vault.entries.filter((e) => e.cipherId === cipher.id);

  const selectCipher = (id) => {
    const next = findCipher(id);
    setState({ ...state, cipherId: id, keys: defaultKeys(next) });
  };

  return (
    <div className="split split--sidebar">
      <Pane
        title="Ciphers"
        flush
        actions={<Chip>{allCiphers().length}</Chip>}
      >
        <div style={{ padding: '10px 12px' }}>
          <input
            type="text"
            placeholder="Filter…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            spellCheck={false}
          />
        </div>
        <div className="list">
          {groups.map(({ category, ciphers }) => (
            <React.Fragment key={category}>
              <div className="list__group">{category}</div>
              {ciphers.map((c) => (
                <button
                  key={c.id}
                  className="list__item"
                  aria-current={c.id === cipher.id}
                  onClick={() => selectCipher(c.id)}
                >
                  {c.name}
                  <span className="spacer" />
                  <small>{c.year}</small>
                </button>
              ))}
            </React.Fragment>
          ))}
        </div>
      </Pane>

      <section className="pane pane--scroll">
        <header className="pane__head">
          <span className="pane__title">{cipher.name}</span>
          <Chip tone={strengthTone[cipher.strength]} title={STRENGTHS[cipher.strength]?.note}>
            {STRENGTHS[cipher.strength]?.label}
          </Chip>
          <span className="spacer" />
          <div className="row">
            <button
              className={`btn btn--sm${direction === 'encode' ? ' btn--primary' : ''}`}
              onClick={() => setState({ ...state, direction: 'encode' })}
            >
              Encode
            </button>
            <button
              className={`btn btn--sm${direction === 'decode' ? ' btn--primary' : ''}`}
              onClick={() => setState({ ...state, direction: 'decode' })}
            >
              Decode
            </button>
          </div>
        </header>

        <div className="pane__body">
          <div className="stack">
            <p className="hint" style={{ marginTop: 0 }}>
              {cipher.summary}
            </p>

            <div className="split--halves" style={{ display: 'grid', gap: 14 }}>
              <div className="field">
                <label className="label" htmlFor="wb-input">
                  {direction === 'encode' ? 'Plaintext' : 'Ciphertext'}
                  <button
                    className="btn btn--ghost btn--sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => setState({ ...state, input: cipher.sample || 'ATTACK AT DAWN' })}
                  >
                    Use sample
                  </button>
                </label>
                <textarea
                  id="wb-input"
                  className="textarea--cipher mono"
                  value={input}
                  spellCheck={false}
                  onChange={(e) => setState({ ...state, input: e.target.value })}
                  placeholder="Type or paste text here…"
                />
              </div>

              <div className="field">
                <label className="label">
                  {direction === 'encode' ? 'Ciphertext' : 'Plaintext'}
                  <span className="spacer" style={{ flex: 1 }} />
                  <span className="hint mono">{formatMs(elapsed)}</span>
                </label>
                <div className={`output${error ? ' output--error' : direction === 'decode' ? ' output--plain' : ''}`}>
                  {error ? `⚠ ${error}` : output || <span className="hint">—</span>}
                </div>
                <div className="row">
                  <button className="btn btn--sm" disabled={!output} onClick={() => navigator.clipboard?.writeText(output)}>
                    Copy
                  </button>
                  <button
                    className="btn btn--sm"
                    disabled={!output}
                    onClick={() => setState({ ...state, input: output, direction: direction === 'encode' ? 'decode' : 'encode' })}
                  >
                    Swap into input
                  </button>
                  <button className="btn btn--sm" disabled={!output} onClick={() => onSendToCracker(output)}>
                    Send to cracker
                  </button>
                </div>
              </div>
            </div>

            <div className="split--halves" style={{ display: 'grid', gap: 14 }}>
              <div className="card">
                <div className="row" style={{ marginBottom: 10 }}>
                  <span className="pane__title">Key</span>
                  <span className="spacer" style={{ flex: 1 }} />
                  {cipher.generate ? (
                    <button
                      className="btn btn--sm"
                      onClick={() => setState({ ...state, keys: { ...keys, ...cipher.generate(input) } })}
                    >
                      Generate
                    </button>
                  ) : null}
                  <button
                    className="btn btn--sm"
                    disabled={!cipher.keys?.length}
                    onClick={() => onSaveKey(newEntry(cipher.id, keys, `${cipher.name} key`))}
                  >
                    Save to vault
                  </button>
                </div>
                <KeyPanel cipher={cipher} values={keys} onChange={(next) => setState({ ...state, keys: next })} />

                {savedKeys.length ? (
                  <div className="stack stack--tight" style={{ marginTop: 12 }}>
                    <span className="label">Saved keys</span>
                    <div className="row">
                      {savedKeys.map((entry) => (
                        <button
                          key={entry.id}
                          className="btn btn--sm btn--ghost"
                          onClick={() => setState({ ...state, keys: { ...defaultKeys(cipher), ...entry.keys } })}
                        >
                          {entry.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="row" style={{ marginTop: 12 }}>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      checked={preserveFormat}
                      onChange={(e) => setState({ ...state, preserveFormat: e.target.checked })}
                    />
                    <span>Keep spacing and case</span>
                  </label>
                  <div className="field" style={{ width: 120 }}>
                    <label className="label" htmlFor="wb-group">
                      Group size
                    </label>
                    <input
                      id="wb-group"
                      type="number"
                      min={0}
                      max={12}
                      value={groupSize}
                      disabled={preserveFormat}
                      onChange={(e) => setState({ ...state, groupSize: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </div>

              <div className="card">
                <span className="pane__title">Measurements</span>
                <div className="stats-grid" style={{ margin: '10px 0 14px' }}>
                  <Stat label="Letters" value={stats.letters} />
                  <Stat label="IC" value={stats.ic.toFixed(4)} title="Index of coincidence: English ≈ 0.067, random ≈ 0.038" />
                  <Stat label="Entropy" value={`${stats.entropy.toFixed(2)}`} title="Bits per character" />
                  <Stat label="English" value={`${stats.english}%`} title="How much this reads as English" />
                </div>
                <FrequencyBars text={output || input} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Letter histogram with the English expectation drawn behind it. */
function FrequencyBars({ text }) {
  const frequencies = useMemo(() => letterFrequencies(text), [text]);
  const peak = Math.max(1, ...frequencies.map((f) => Math.max(f.pct, f.expected)));
  return (
    <div>
      <div className="bars">
        {frequencies.map((f) => (
          <div className="bars__col" key={f.letter} title={`${f.letter}: ${f.count} (${f.pct.toFixed(1)}%, English ${f.expected}%)`}>
            <div
              className="bars__bar"
              style={{
                height: `${(f.pct / peak) * 100}%`,
                background: f.pct > f.expected ? 'var(--amber)' : 'var(--steel-500)',
              }}
            />
          </div>
        ))}
      </div>
      <div className="bars" style={{ height: 'auto', marginTop: 3 }}>
        {frequencies.map((f) => (
          <div className="bars__label" key={f.letter}>
            {f.letter}
          </div>
        ))}
      </div>
    </div>
  );
}
