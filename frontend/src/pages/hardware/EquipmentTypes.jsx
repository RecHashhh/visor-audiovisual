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
  const available = [...counts.keys()].filter(type => !selected.includes(type)).sort((a, b) => count(b) - count(a));
  const visible = [...included, ...available].filter(type => !query || typeLabel(type).toLowerCase().includes(query.trim().toLowerCase()));
  const units = included.reduce((total, type) => total + count(type), 0);

  return <ConfigPanel id="tipos" title="Tipos de equipo"
    description="Tipos de RIP_TIC que cuentan en compras, bajas, estado y en el filtro Tipo. El número es el total de unidades registradas."
    stats={[['En el tablero', included.length], ['Unidades incluidas', units.toLocaleString('es')], ['Disponibles', [...counts.keys()].filter(type => !selected.includes(type)).length]]}
    toolbar={<>
      <input type="search" className="hwc-search" placeholder="Buscar tipo" aria-label="Buscar tipo"
        value={query} onChange={event => setQuery(event.target.value)} />
      <span className="hwc-spacer" />
      <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => setSelected(HARDWARE_TYPES)}>Restablecer</button>
    </>}
    dirty={dirty} saving={saving} canSave={selected.length > 0} onSave={async () => {
      const result = await onSave(selected);
      if (result) setSelected(result.equipmentTypes);
    }} onDiscard={discard}
    problem={!selected.length ? 'Deja al menos un tipo en el tablero' : ''}>
    <div className="hwc-table-wrap"><table className="hwc-table">
      <thead><tr><th scope="col">Tipo en RIP_TIC</th><th scope="col">Cuenta en el tablero, compras y bajas</th><th scope="col" className="num">Equipos</th><th scope="col">Acciones</th></tr></thead>
      <tbody>{visible.map(type => {
        const on = selected.includes(type);
        return <tr key={type}>
          <td className="hwc-type-name">{typeLabel(type)}{type === 'CELULAR' && <small>incluye MOVIL</small>}</td>
          <td><span className={`hx-pill ${on ? 'hx-pill-ok' : 'hx-pill-bad'}`}>{on ? 'Sí' : 'No'}</span></td>
          <td className="num">{count(type).toLocaleString('es')}</td>
          <td className="hwc-actions"><button type="button" className="btn btn-ghost" disabled={saving}
            aria-label={`${on ? 'Quitar' : 'Agregar'} ${typeLabel(type)} ${on ? 'del' : 'al'} tablero`}
            onClick={() => setSelected(on ? selected.filter(t => t !== type) : [...selected, type])}>{on ? 'Quitar' : 'Agregar'}</button></td>
        </tr>;
      })}
      {!visible.length && <tr><td colSpan={4} className="hwc-muted">Sin coincidencias.</td></tr>}</tbody>
    </table></div>
  </ConfigPanel>;
}
