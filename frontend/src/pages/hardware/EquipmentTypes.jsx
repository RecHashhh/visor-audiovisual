import { useState } from 'react';
import { ConfigPanel, useDraft } from './configKit';
import { canonicalType, HARDWARE_TYPES } from './metrics';
import { typeLabel } from './v3Metrics';

// Qué tipos de RIP_TIC entran al tablero. MOVIL ya se cuenta como CELULAR.
export default function EquipmentTypes({ types, items, onSave, saving, onDirtyChange }) {
  const [selected, setSelected, dirty, discard] = useDraft(types, onDirtyChange);
  const [query, setQuery] = useState('');
  const counts = new Map();
  for (const item of items) {
    const type = canonicalType(item.type) || 'SIN TIPO';
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  const count = type => counts.get(type) || 0;
  const included = [...selected].sort((a, b) => count(b) - count(a));
  const available = [...counts.keys()].filter(type => !selected.includes(type) &&
    (!query || typeLabel(type).toLowerCase().includes(query.trim().toLowerCase()))).sort((a, b) => count(b) - count(a));
  const units = included.reduce((total, type) => total + count(type), 0);
  const row = (type, action) => <li key={type}>
    <span className="hwc-type-name">{typeLabel(type)}{type === 'CELULAR' && <small>incluye MOVIL</small>}</span>
    <span className="hwc-type-count">{count(type).toLocaleString('es')}</span>
    {action}
  </li>;

  return <ConfigPanel id="tipos" title="Tipos de equipo"
    description="Tipos de RIP_TIC que cuentan en compras, bajas, estado y en el filtro Tipo. El número es el total de unidades registradas."
    stats={[['En el tablero', included.length], ['Unidades incluidas', units.toLocaleString('es')], ['Disponibles', [...counts.keys()].filter(type => !selected.includes(type)).length]]}
    toolbar={<>
      <input type="search" className="hwc-search" placeholder="Buscar tipo disponible" aria-label="Buscar tipo"
        value={query} onChange={event => setQuery(event.target.value)} />
      <span className="hwc-spacer" />
      <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setSelected(HARDWARE_TYPES)}>Restablecer</button>
    </>}
    dirty={dirty} saving={saving} canSave={selected.length > 0} onSave={async () => {
      const result = await onSave(selected);
      if (result) setSelected(result.equipmentTypes);
    }} onDiscard={discard}
    problem={!selected.length ? 'Deja al menos un tipo en el tablero' : ''}>
    <div className="hwc-split">
      <section className="hwc-list" aria-labelledby="types-in">
        <header><h3 id="types-in">En el tablero</h3><span className="hwc-muted">{included.length} tipos</span></header>
        <ul>{included.map(type => row(type, <button type="button" className="icon-btn" disabled={saving}
          aria-label={`Quitar ${typeLabel(type)} del tablero`} title="Quitar" onClick={() => setSelected(selected.filter(t => t !== type))}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M6 12h12" /></svg>
        </button>))}</ul>
      </section>
      <section className="hwc-list" aria-labelledby="types-out">
        <header><h3 id="types-out">Disponibles en RIP_TIC</h3><span className="hwc-muted">{available.length} tipos</span></header>
        <ul>{available.map(type => row(type, <button type="button" className="icon-btn" disabled={saving}
          aria-label={`Agregar ${typeLabel(type)} al tablero`} title="Agregar" onClick={() => setSelected([...selected, type])}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M12 6v12M6 12h12" /></svg>
        </button>))}
        {!available.length && <li className="hwc-muted">Sin coincidencias.</li>}</ul>
      </section>
    </div>
  </ConfigPanel>;
}
