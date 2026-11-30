import { useState } from 'react';
import { canonicalType } from './metrics';
import { typeLabel } from './v3Metrics';

// Qué tipos de RIP_TIC entran al tablero. MOVIL ya se cuenta como CELULAR.
export default function EquipmentTypes({ types, items, onSave, saving }) {
  const [selected, setSelected] = useState(types);
  const counts = new Map();
  for (const item of items) {
    const type = canonicalType(item.type) || 'SIN TIPO';
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  const options = [...counts].sort((a, b) =>
    Number(types.includes(b[0])) - Number(types.includes(a[0])) || b[1] - a[1]);
  const toggle = type => setSelected(selected.includes(type) ? selected.filter(t => t !== type) : [...selected, type]);
  return <section className="hw-config-panel" aria-labelledby="equipment-types-title">
    <h2 id="equipment-types-title">Tipos de equipo</h2>
    <p>Tipos que cuentan en compras, bajas, estado y el filtro Tipo. El número es el total de unidades en RIP_TIC.</p>
    <div className="hw-type-grid">
      {options.map(([type, count]) => <label key={type}>
        <input type="checkbox" checked={selected.includes(type)} disabled={saving} onChange={() => toggle(type)} />
        {typeLabel(type)} <small>{count.toLocaleString('es')}</small>
      </label>)}
    </div>
    <div className="hw-toolbar">
      <button type="button" className="btn" disabled={saving || !selected.length} onClick={() => onSave(selected)}>
        {saving ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="btn" disabled={saving} onClick={() => setSelected(types)}>Descartar cambios</button>
    </div>
  </section>;
}
