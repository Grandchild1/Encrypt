/**
 * Forge — build a cipher out of other ciphers.
 *
 * A pipeline of stages, each one a cipher already on the shelf, with parameters
 * you expose at the top level and reference from any stage as $name. The self
 * test round-trips the sample after every edit, so a broken pipeline is
 * obvious immediately rather than the first time you rely on it.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pane, Chip, Empty, KeyField } from '../components/controls.jsx';
import { TEMPLATES, newCustom, selfTest, stageOptions } from '../lib/forge.js';
import { findCipher, defaultKeys } from '../lib/ciphers/index.js';

export default function Forge({ customs, setCustoms, onOpen }) {
  const [selectedId, setSelectedId] = useState(customs[0]?.id ?? null);
  const def = customs.find((c) => c.id === selectedId) || null;

  const create = (templateId) => {
    const next = newCustom(templateId);
    setCustoms([next, ...customs]);
    setSelectedId(next.id);
  };

  const update = (patch) => setCustoms(customs.map((c) => (c.id === def.id ? { ...c, ...patch } : c)));
  const remove = (id) => {
    setCustoms(customs.filter((c) => c.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  return (
    <div className="split split--sidebar">
      <Pane title="Your ciphers" flush actions={<Chip>{customs.length}</Chip>}>
        <div className="list">
          {customs.map((c) => (
            <button key={c.id} className="list__item" aria-current={c.id === selectedId} onClick={() => setSelectedId(c.id)}>
              {c.name}
              <span className="spacer" />
              <small>{(c.stages || []).length} stage{(c.stages || []).length === 1 ? '' : 's'}</small>
            </button>
          ))}
          {!customs.length ? <div className="hint" style={{ padding: 14 }}>Nothing forged yet.</div> : null}
        </div>
        <div style={{ padding: 12, borderTop: '1px solid var(--rule)' }}>
          <div className="label" style={{ marginBottom: 6 }}>
            Start from a template
          </div>
          <div className="stack stack--tight">
            {TEMPLATES.map((t) => (
              <button key={t.id} className="btn btn--sm" onClick={() => create(t.id)} title={t.description}>
                {t.name}
              </button>
            ))}
          </div>
        </div>
      </Pane>

      {def ? (
        <Editor def={def} update={update} onDelete={() => remove(def.id)} onOpen={onOpen} />
      ) : (
        <section className="pane">
          <Empty glyph="⚒">
            Pick a template on the left to start a cipher of your own. Each template is a working pipeline you can take
            apart.
          </Empty>
        </section>
      )}
    </div>
  );
}

function Editor({ def, update, onDelete, onOpen }) {
  const [test, setTest] = useState(null);
  const options = useMemo(stageOptions, []);

  useEffect(() => {
    let cancelled = false;
    selfTest(def).then((result) => {
      if (!cancelled) setTest(result);
    });
    return () => {
      cancelled = true;
    };
  }, [def]);

  const stages = def.stages || [];
  const params = def.params || [];

  const setStage = (index, patch) =>
    update({ stages: stages.map((s, i) => (i === index ? { ...s, ...patch } : s)) });

  const addStage = () => {
    const cipher = findCipher('caesar');
    update({ stages: [...stages, { cipherId: cipher.id, keys: defaultKeys(cipher) }] });
  };

  const moveStage = (index, delta) => {
    const next = [...stages];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    update({ stages: next });
  };

  const addParam = () =>
    update({
      params: [...params, { name: `param${params.length + 1}`, label: `Parameter ${params.length + 1}`, type: 'text', default: '' }],
    });

  return (
    <section className="pane pane--scroll">
      <header className="pane__head">
        <span className="pane__title">Forge</span>
        {test ? (
          <Chip tone={test.ok && test.lossless ? 'green' : test.ok ? 'amber' : 'red'}>
            {test.ok ? (test.lossless ? 'round-trips' : 'lossy') : 'error'}
          </Chip>
        ) : null}
        <span className="spacer" />
        <button className="btn btn--sm btn--primary" disabled={!stages.length} onClick={() => onOpen(def.id)}>
          Open in Workbench
        </button>
        <button className="btn btn--sm btn--danger" onClick={onDelete}>
          Delete
        </button>
      </header>

      <div className="pane__body">
        <div className="stack">
          <div className="row" style={{ gap: 12 }}>
            <div className="field grow">
              <label className="label" htmlFor="forge-name">
                Name
              </label>
              <input id="forge-name" type="text" value={def.name} onChange={(e) => update({ name: e.target.value })} />
            </div>
            <div className="field grow">
              <label className="label" htmlFor="forge-sample">
                Sample text
              </label>
              <input id="forge-sample" type="text" value={def.sample || ''} onChange={(e) => update({ sample: e.target.value })} />
            </div>
          </div>

          <div className="field">
            <label className="label" htmlFor="forge-summary">
              Description
            </label>
            <textarea
              id="forge-summary"
              rows={2}
              value={def.summary || ''}
              onChange={(e) => update({ summary: e.target.value })}
              placeholder="What is this cipher for, and what does each layer hide?"
            />
          </div>

          {/* ------------------------- parameters ------------------------- */}
          <div className="card">
            <div className="row">
              <span className="pane__title">Parameters</span>
              <span className="hint">reference one from any stage as $name</span>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="btn btn--sm" onClick={addParam}>
                Add parameter
              </button>
            </div>
            <div className="stack stack--tight" style={{ marginTop: 10 }}>
              {params.map((p, i) => (
                <div className="row" key={i} style={{ gap: 8, flexWrap: 'nowrap' }}>
                  <input
                    type="text"
                    value={p.name}
                    style={{ width: 130 }}
                    onChange={(e) =>
                      update({ params: params.map((x, j) => (j === i ? { ...x, name: e.target.value.replace(/\W/g, '') } : x)) })
                    }
                    title="Name used in $references"
                  />
                  <input
                    type="text"
                    value={p.label}
                    onChange={(e) => update({ params: params.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })}
                    title="Label shown in the Workbench"
                  />
                  <input
                    type="text"
                    value={p.default ?? ''}
                    onChange={(e) => update({ params: params.map((x, j) => (j === i ? { ...x, default: e.target.value } : x)) })}
                    title="Default value"
                  />
                  <button
                    className="btn btn--sm btn--ghost"
                    onClick={() => update({ params: params.filter((_, j) => j !== i) })}
                    title="Remove"
                  >
                    ×
                  </button>
                </div>
              ))}
              {!params.length ? <div className="hint">No parameters — every stage uses its own fixed key.</div> : null}
            </div>
          </div>

          {/* --------------------------- stages --------------------------- */}
          <div className="card">
            <div className="row">
              <span className="pane__title">Pipeline</span>
              <span className="hint">encoding runs top to bottom; decoding runs bottom to top</span>
              <span className="spacer" style={{ flex: 1 }} />
              <button className="btn btn--sm" onClick={addStage}>
                Add stage
              </button>
            </div>

            <div className="stack stack--tight" style={{ marginTop: 10 }}>
              {stages.map((stage, index) => {
                const cipher = findCipher(stage.cipherId);
                return (
                  <React.Fragment key={index}>
                    {index > 0 ? <div className="pipeline-arrow">↓</div> : null}
                    <div className="stack stack--tight">
                      <div className="stage-card">
                        <span className="stage-card__index">{index + 1}</span>
                        <select
                          value={stage.cipherId}
                          onChange={(e) => {
                            const next = findCipher(e.target.value);
                            setStage(index, { cipherId: e.target.value, keys: defaultKeys(next) });
                          }}
                        >
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.category} — {o.name}
                            </option>
                          ))}
                        </select>
                        <button className="btn btn--sm btn--icon" onClick={() => moveStage(index, -1)} title="Move up">
                          ↑
                        </button>
                        <button className="btn btn--sm btn--icon" onClick={() => moveStage(index, 1)} title="Move down">
                          ↓
                        </button>
                        <button
                          className="btn btn--sm btn--icon btn--danger"
                          onClick={() => update({ stages: stages.filter((_, j) => j !== index) })}
                          title="Remove stage"
                        >
                          ×
                        </button>
                      </div>
                      <div style={{ paddingLeft: 32 }}>
                        <div className="stack stack--tight">
                          {(cipher?.keys || []).map((spec) => (
                            <KeyField
                              key={spec.name}
                              spec={{ ...spec, help: `${spec.help || ''} Use $name to bind a parameter.`.trim() }}
                              value={stage.keys?.[spec.name]}
                              onChange={(v) => setStage(index, { keys: { ...stage.keys, [spec.name]: v } })}
                            />
                          ))}
                          {!cipher?.keys?.length ? <div className="hint">{cipher?.name} takes no key.</div> : null}
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
              {!stages.length ? <div className="hint">No stages yet — add one to make this cipher do something.</div> : null}
            </div>
          </div>

          {/* -------------------------- self test -------------------------- */}
          {test ? (
            <div className={`notice ${test.ok ? (test.lossless ? 'notice--ok' : 'notice--warn') : 'notice--error'}`}>
              <div style={{ marginBottom: test.encoded ? 6 : 0 }}>{test.note}</div>
              {test.encoded ? (
                <div className="mono" style={{ fontSize: 11.5, wordBreak: 'break-word' }}>
                  {def.sample} → {test.encoded} → {test.decoded}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
