/**
 * macos-window.jsx — the application shell.
 *
 * A macOS-style window frame with working traffic lights: close hides the
 * window behind a re-open shade, minimise collapses it to its titlebar, and
 * maximise toggles the full-bleed layout. The chrome owns nothing about
 * ciphers; it takes a title, a tab strip, and a status line.
 */
import React, { useState } from 'react';

export function TrafficLights({ onClose, onMinimise, onMaximise }) {
  return (
    <div className="lights">
      <button className="light light--close" onClick={onClose} title="Close" aria-label="Close">
        <span>×</span>
      </button>
      <button className="light light--min" onClick={onMinimise} title="Minimise" aria-label="Minimise">
        <span>–</span>
      </button>
      <button className="light light--max" onClick={onMaximise} title="Zoom" aria-label="Zoom">
        <span>+</span>
      </button>
    </div>
  );
}

export function Tabs({ tabs, active, onSelect }) {
  return (
    <div className="toolbar" role="tablist" aria-label="Sections">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          className="tab"
          aria-selected={active === tab.id}
          onClick={() => onSelect(tab.id)}
          title={tab.description}
        >
          <span className="tab__glyph" aria-hidden="true">
            {tab.glyph}
          </span>
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export default function MacWindow({ title, subtitle, badge, tabs, active, onSelect, status, children }) {
  const [state, setState] = useState('open'); // open | minimised | closed

  if (state === 'closed') {
    return (
      <div className="empty" style={{ height: '100%' }}>
        <div className="empty__glyph" aria-hidden="true">
          🔐
        </div>
        <div>Cipherworks is closed.</div>
        <button className="btn btn--primary" onClick={() => setState('open')}>
          Reopen the workbench
        </button>
      </div>
    );
  }

  return (
    <div className="window" style={state === 'minimised' ? { height: 'auto' } : undefined}>
      <div className="titlebar" onDoubleClick={() => setState(state === 'minimised' ? 'open' : 'minimised')}>
        <TrafficLights
          onClose={() => setState('closed')}
          onMinimise={() => setState('minimised')}
          onMaximise={() => setState(state === 'minimised' ? 'open' : 'minimised')}
        />
        <div className="titlebar__title">
          {title}
          {subtitle ? <small>{subtitle}</small> : null}
        </div>
        <div className="titlebar__side">{badge}</div>
      </div>

      {state === 'open' ? (
        <>
          <Tabs tabs={tabs} active={active} onSelect={onSelect} />
          <div className="stage">{children}</div>
          <div className="statusbar">{status}</div>
        </>
      ) : null}
    </div>
  );
}
