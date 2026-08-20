/**
 * The small shared widgets: key fields driven by a cipher's key spec, panes,
 * chips, meters. Keeping them here means a panel file is mostly layout.
 */
import React from 'react';

export function Pane({ title, actions, children, scroll = true, flush = false }) {
  return (
    <section className="pane">
      {title || actions ? (
        <header className="pane__head">
          <span className="pane__title">{title}</span>
          <span className="spacer" />
          {actions}
        </header>
      ) : null}
      <div className={`pane__body${flush ? ' pane__body--flush' : ''}`} style={scroll ? undefined : { overflow: 'hidden' }}>
        {children}
      </div>
    </section>
  );
}

export const Chip = ({ tone = '', children, title }) => (
  <span className={`chip${tone ? ` chip--${tone}` : ''}`} title={title}>
    {children}
  </span>
);

export const Meter = ({ value, tone }) => (
  <div className="meter">
    <div
      className={`meter__fill${tone === 'green' ? ' meter__fill--green' : ''}`}
      style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
    />
  </div>
);

export function Stat({ label, value, title }) {
  return (
    <div className="stat" title={title}>
      <span className="stat__value">{value}</span>
      <span className="stat__label">{label}</span>
    </div>
  );
}

/** Renders one field from a cipher's key specification. */
export function KeyField({ spec, value, onChange }) {
  const id = `key-${spec.name}`;
  const common = { id, value: value ?? spec.default ?? '', onChange: (e) => onChange(e.target.value) };

  if (spec.type === 'toggle') {
    return (
      <label className="toggle" htmlFor={id}>
        <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        <span>{spec.label}</span>
      </label>
    );
  }

  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {spec.label}
      </label>
      {spec.type === 'select' ? (
        <select {...common}>
          {(spec.options || []).map((option) => (
            <option key={String(option.value)} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : spec.type === 'textarea' ? (
        <textarea {...common} rows={3} placeholder={spec.placeholder} />
      ) : (
        <input
          {...common}
          type={spec.type === 'number' ? 'number' : 'text'}
          min={spec.min}
          max={spec.max}
          placeholder={spec.placeholder}
          spellCheck={false}
        />
      )}
      {spec.help ? <span className="hint">{spec.help}</span> : null}
    </div>
  );
}

/** All the key fields for a cipher, plus its Generate button when it has one. */
export function KeyPanel({ cipher, values, onChange, extra }) {
  if (!cipher) return null;
  if (!cipher.keys?.length) {
    return <div className="hint">{cipher.name} takes no key — recognising the cipher is the whole secret.</div>;
  }
  return (
    <div className="stack stack--tight">
      {cipher.keys.map((spec) => (
        <KeyField
          key={spec.name}
          spec={spec}
          value={values[spec.name]}
          onChange={(v) => onChange({ ...values, [spec.name]: v })}
        />
      ))}
      {extra}
    </div>
  );
}

export const Empty = ({ glyph = '◦', children }) => (
  <div className="empty">
    <div className="empty__glyph" aria-hidden="true">
      {glyph}
    </div>
    <div>{children}</div>
  </div>
);
