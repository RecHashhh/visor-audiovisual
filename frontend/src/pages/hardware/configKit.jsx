import Help from '../../components/Help';
import { useEffect, useRef, useState } from 'react';

const ICONS = {
  consorcios: <><path d="M3 21V9l5-3 5 3v12M13 21V4h8v17M6 12h4M16 8h2M16 12h2M16 16h2" /></>,
  correcciones: <><path d="m4 16 12-12 4 4L8 20H4zM13 7l4 4M14 20h7" /></>,
  accesos: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21 20c0-2.6-1.6-4.8-4-5.6" /></>,
  facturas: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></>,
  empresas: <><path d="M4 21V7l8-4 8 4v14" /><path d="M9 21v-5h6v5M8 10h.01M12 10h.01M16 10h.01" /></>,
  tipos: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  cargos: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7" /><path d="m16 16 5 5M21 16l-5 5" /></>,
  precios: <><circle cx="12" cy="12" r="9" /><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2.2 0 3 6 1.6 6 4.6 0 1.3-1.3 2.2-3 2.2-1.4 0-2.6-.6-3.1-1.6M12 6v2M12 16v2" /></>,
};
export const Icon = ({ name, size = 18 }) => <svg className="hwc-icon" viewBox="0 0 24 24" width={size} height={size} fill="none"
  stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>;

/** Descripciones breves; el detalle de cada sección queda en la ayuda de la cabecera. */
const DESCRIPTIONS = {
  accesos: 'Cada correo o dominio ve solo las empresas y proyectos elegidos.',
  facturas: 'Asigna la empresa compradora de cada factura.',
  empresas: 'RUC y nombres cortos que se muestran en filtros y tablas.',
  consorcios: 'Reconoce el consorcio por el texto del proyecto.',
  correcciones: 'Corrige la empresa por texto o por código de equipo.',
  tipos: 'Tipos de RIP_TIC que cuentan en el tablero, compras y bajas.',
  cargos: 'Cargos que quedan fuera del personal objetivo.',
  precios: 'Precio por usuario al mes para estimar el costo y el ahorro.',
  funciones: 'Partes del tablero que se pueden esconder sin borrar sus datos.',
};

export function ConfigPanel({ id, title, description, help, stats = [], toolbar, dirty, saving, canSave = true, problem, notice,
  onSave, onDiscard, children }) {
  return <section className="hwc-panel" aria-labelledby={`${id}-title`}>
    <header className="hwc-head">
      <div className="hwc-head-text">
        <div className="hx-config-title"><h2 id={`${id}-title`}>{title}</h2>
          {(help || description) && <Help asButton text={[description, help].filter(Boolean).join(' ')} />}</div>
        <p>{DESCRIPTIONS[id] || description}
          {stats.length > 0 && <small className="hx-config-counts">{stats.map(([label, value]) => `${value} ${label.toLowerCase()}`).join(' · ')}</small>}
        </p>
      </div>
      {toolbar && <div className="hx-config-tools">{toolbar}</div>}
    </header>
    <div className="hwc-body">{children}</div>
    {onSave && <footer className={`hwc-savebar${dirty ? ' is-dirty' : ''}`}>
      <span className="hwc-savebar-state" role="status">
        {problem ? <span className="hwc-problem">{problem}</span> :
          notice ? notice : dirty ? 'Tienes cambios sin guardar' : 'Todo guardado'}
      </span>
      <button type="button" className="btn btn-ghost" disabled={!dirty || saving} onClick={onDiscard}>Descartar</button>
      <button type="button" className="btn btn-primary" disabled={!dirty || saving || !canSave} onClick={onSave}>
        {saving ? 'Guardando…' : 'Guardar cambios'}
      </button>
    </footer>}
  </section>;
}

export function ConfigSkeleton({ rows = 5 }) {
  return <div className="hwc-panel" aria-busy="true" aria-label="Cargando configuración">
    <div className="hwc-head"><div className="hwc-head-text">
      <div className="skel" style={{ width: 220, height: 20 }} />
      <div className="skel" style={{ width: 'min(360px, 100%)', height: 12, marginTop: 10 }} />
    </div><div className="hwc-stats">{[0, 1, 2].map(i => <div key={i}><div className="skel" style={{ width: 70, height: 30 }} /></div>)}</div></div>
    <div className="hwc-toolbar" aria-hidden="true"><div className="skel" style={{ width: 'min(240px, 100%)', height: 36 }} /></div>
    <div className="hwc-body">{Array.from({ length: rows }, (_, i) =>
      <div key={i} className="skel hwc-skel-row" style={{ opacity: 1 - i * 0.14 }} />)}</div>
    <div className="hwc-savebar" aria-hidden="true"><div className="skel" style={{ width: 'min(220px, 100%)', height: 32 }} /></div>
  </div>;
}

/** Borrador editable de una sección: avisa al contenedor si hay cambios y permite descartarlos. */
export function useDraft(source, onDirtyChange, prepare = value => value) {
  const [draft, setDraft] = useState(() => prepare(source));
  const key = JSON.stringify(source);
  const last = useRef(key);
  useEffect(() => {
    // Al guardar, la fuente cambia: el borrador pasa a ser lo guardado.
    if (last.current !== key) { last.current = key; setDraft(prepare(source)); }
  }, [key, source]);
  const dirty = JSON.stringify(draft, (name, value) => name === '_key' ? undefined : value) !== key;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  return [draft, setDraft, dirty, () => setDraft(prepare(source))];
}

// La identidad de una fila no depende de los campos que la persona está editando.
export const keyedRows = rows => rows.map(row => ({ ...row, _key: crypto.randomUUID() }));
export const keyedAccess = access => ({ ...access, rules: keyedRows(access.rules) });
export const withoutKeys = rows => rows.map(({ _key, ...row }) => row);
