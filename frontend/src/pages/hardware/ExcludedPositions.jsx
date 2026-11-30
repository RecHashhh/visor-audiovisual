import { useState } from 'react';

const NEWLINE = '\n';

export default function ExcludedPositions({ positions, onSave, saving }) {
  const [text, setText] = useState(positions.join(NEWLINE));
  return <section className="hw-config-panel" aria-labelledby="excluded-title">
    <h2 id="excluded-title">Cargos excluidos</h2>
    <p>Personas que no cuentan como personal objetivo. Un cargo por línea; se excluye si contiene el texto, sin distinguir tildes ni mayúsculas.</p>
    <textarea aria-label="Lista de cargos excluidos" value={text} rows={10}
      onChange={event => setText(event.target.value)} />
    <div className="hw-toolbar">
      <button type="button" className="btn" disabled={saving}
        onClick={() => onSave([...new Set(text.split(NEWLINE).map(row => row.trim()).filter(Boolean))])}>
        {saving ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="btn" disabled={saving} onClick={() => setText(positions.join(NEWLINE))}>Descartar cambios</button>
    </div>
  </section>;
}
