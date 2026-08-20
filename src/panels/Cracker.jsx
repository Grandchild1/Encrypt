/**
 * Cracker — paste ciphertext, get an identification and a ranked list of
 * candidate plaintexts. The panel shows its reasoning: which attack is running,
 * what the statistics say, and why each guess was made.
 */
import React, { useMemo, useState } from 'react';
import { Pane, Chip, Meter, Stat, Empty } from '../components/controls.jsx';
import { autoCrack, crack, cancelAll } from '../lib/crack/client.js';
import { identify, SOLVERS, UNBREAKABLE, DECODERS } from '../lib/crack/index.js';
import { profile, periodIC } from '../lib/analysis/index.js';
import { findCipher } from '../lib/ciphers/index.js';
import { formatMs, onlyLetters } from '../lib/support.js';

export default function Cracker({ text, setText, customDefs, onApply }) {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [message, setMessage] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [attack, setAttack] = useState('auto');

  const guesses = useMemo(() => identify(text), [text]);
  const stats = useMemo(() => profile(text), [text]);
  const periods = useMemo(() => (onlyLetters(text).length > 30 ? periodIC(onlyLetters(text), 16) : []), [text]);

  const start = async (mode = attack) => {
    if (!text.trim()) return;
    setRunning(true);
    setCandidates([]);
    setMessage(null);
    setProgress({ stage: 'starting', fraction: 0 });
    const began = performance.now();
    const handlers = {
      onProgress: (p) => setProgress(p),
      onCandidate: (c) => setCandidates((prev) => [...prev, c].sort((a, b) => b.score - a.score).slice(0, 12)),
    };
    try {
      const result =
        mode === 'auto'
          ? await autoCrack(text, customDefs, handlers)
          : await crack(mode, text, customDefs, handlers);
      setCandidates((result.candidates || []).slice(0, 12));
      setMessage(result.message || null);
    } catch (err) {
      if (err.message !== 'cancelled') setMessage(err.message);
    } finally {
      setElapsed(performance.now() - began);
      setRunning(false);
      setProgress(null);
    }
  };

  const stop = () => {
    cancelAll();
    setRunning(false);
    setProgress(null);
    setMessage('Stopped.');
  };

  const attackable = [
    { id: 'auto', label: 'Automatic — identify, then attack' },
    ...Object.entries(SOLVERS).map(([id, solver]) => ({
      id,
      label: `${findCipher(id)?.name || id} — ${solver.label}`,
    })),
    ...DECODERS.map((id) => ({ id, label: `${findCipher(id)?.name || id} — decode` })),
  ];

  return (
    <div className="split split--wide">
      <Pane title="Analysis">
        <div className="stack">
          <div className="stats-grid">
            <Stat label="Letters" value={stats.letters} />
            <Stat label="IC" value={stats.ic.toFixed(4)} title="English ≈ 0.067, random ≈ 0.038" />
            <Stat label="χ²/n" value={(stats.chi / Math.max(1, stats.letters)).toFixed(2)} title="Low means English letter counts — a transposition" />
            <Stat label="English" value={`${stats.english}%`} />
          </div>

          <div className="card">
            <span className="pane__title">Identification</span>
            <div className="stack stack--tight" style={{ marginTop: 8 }}>
              {guesses.length ? (
                guesses.slice(0, 6).map((g) => (
                  <div key={g.cipherId}>
                    <div className="row">
                      <Chip tone={g.confidence > 0.7 ? 'green' : g.confidence > 0.45 ? 'amber' : ''}>
                        {Math.round(g.confidence * 100)}%
                      </Chip>
                      <strong style={{ color: 'var(--ink-100)' }}>{findCipher(g.cipherId)?.name || g.cipherId}</strong>
                    </div>
                    <div className="hint">{g.reason}</div>
                  </div>
                ))
              ) : (
                <span className="hint">Paste ciphertext to see what it looks like.</span>
              )}
            </div>
          </div>

          {periods.length ? (
            <div className="card">
              <span className="pane__title">Period search</span>
              <div className="hint" style={{ marginBottom: 8 }}>
                Column index of coincidence per key length. A bar reaching the dashed English line means a repeating
                key of that period.
              </div>
              <div className="stack stack--tight">
                {periods.slice(0, 12).map((p) => (
                  <div key={p.period} className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                    <span className="mono hint" style={{ width: 20, textAlign: 'right' }}>
                      {p.period}
                    </span>
                    <div className="grow">
                      <Meter value={(p.ic / 0.075) * 100} tone={p.ic > 0.06 ? 'green' : undefined} />
                    </div>
                    <span className="mono hint">{p.ic.toFixed(3)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </Pane>

      <section className="pane pane--scroll">
        <header className="pane__head">
          <span className="pane__title">Cracking desk</span>
          <span className="spacer" />
          <select value={attack} onChange={(e) => setAttack(e.target.value)} style={{ width: 300 }} disabled={running}>
            {attackable.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          {running ? (
            <button className="btn btn--sm btn--danger" onClick={stop}>
              Stop
            </button>
          ) : (
            <button className="btn btn--sm btn--primary" onClick={() => start()} disabled={!text.trim()}>
              Run attack
            </button>
          )}
        </header>

        <div className="pane__body">
          <div className="stack">
            <div className="field">
              <label className="label" htmlFor="ck-input">
                Ciphertext
              </label>
              <textarea
                id="ck-input"
                className="textarea--cipher mono"
                value={text}
                spellCheck={false}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste the intercept here…"
              />
            </div>

            {running ? (
              <div className="card">
                <div className="row" style={{ marginBottom: 8 }}>
                  <Chip tone="amber">running</Chip>
                  <span className="hint">
                    {progress?.label || progress?.stage || 'working'}
                    {progress?.stage && findCipher(progress.stage) ? ` — ${findCipher(progress.stage).name}` : ''}
                  </span>
                </div>
                <Meter value={(progress?.fraction || 0) * 100} />
              </div>
            ) : null}

            {message ? <div className="notice notice--warn">{message}</div> : null}

            {candidates.length ? (
              <div className="stack stack--tight">
                <div className="row">
                  <span className="pane__title">Candidates</span>
                  <span className="hint">ranked by how much they read as English</span>
                  <span className="spacer" style={{ flex: 1 }} />
                  {elapsed ? <span className="hint mono">{formatMs(elapsed)}</span> : null}
                </div>
                {candidates.map((c, i) => (
                  <button
                    key={`${c.cipherId}-${i}`}
                    className={`candidate ${c.score >= 85 ? 'candidate--best' : c.score >= 55 ? 'candidate--good' : 'candidate--weak'}`}
                    onClick={() => onApply(c)}
                    title="Open this key in the Workbench"
                  >
                    <div className="row">
                      <Chip tone={c.score >= 85 ? 'green' : c.score >= 55 ? 'amber' : ''}>{c.score}%</Chip>
                      <strong style={{ color: 'var(--ink-100)' }}>{findCipher(c.cipherId)?.name || c.cipherId}</strong>
                      <span className="hint">{c.note}</span>
                    </div>
                    <div className="candidate__text">{c.plaintext.slice(0, 320)}</div>
                  </button>
                ))}
              </div>
            ) : !running ? (
              <Empty glyph="⌘">
                Run an attack to see candidate plaintexts. Automatic mode identifies the cipher first and then works
                through the attacks that fit, cheapest first.
              </Empty>
            ) : null}

            <div className="card card--flat">
              <span className="pane__title">What cannot be cracked</span>
              <div className="hint" style={{ marginTop: 6 }}>
                {Object.entries(UNBREAKABLE)
                  .slice(0, 3)
                  .map(([id, why]) => (
                    <p key={id} style={{ margin: '4px 0' }}>
                      <strong style={{ color: 'var(--ink-200)' }}>{findCipher(id)?.name || id}:</strong> {why}
                    </p>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
