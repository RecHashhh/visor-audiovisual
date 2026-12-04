import { useState } from 'react';
import { ConfigPanel, useDraft } from './configKit';
import { normalize } from './metrics';

const covers = (rule, position) => Boolean(normalize(rule)) && normalize(position).includes(normalize(rule));

// Misma anatomía que Tipos de equipo: a la izquierda lo excluido, a la derecha los cargos reales de la nómina.
export default function ExcludedPositions({ positions, people = [], onSave, saving, onDirtyChange }) {
  const [list, setList, dirty, discard] = useDraft(positions, onDirtyChange);
  const [query, setQuery] = useState('');
  const matches = rule => people.filter(person => covers(rule, person.position)).length;
  const excluded = people.filter(person => list.some(rule => covers(rule, person.position))).length;
  const byPosition = new Map();
  for (const person of people) {
    const position = String(person.position || '').trim();
    if (position) byPosition.set(position, (byPosition.get(position) || 0) + 1);
  }
  const typed = query.trim();
  const available = [...byPosition].filter(([position]) => !list.some(rule => covers(rule, position)) &&
    (!typed || normalize(position).includes(normalize(typed)))).sort((a, b) => b[1] - a[1]);
  const add = value => {
    if (saving || list.length >= 100) return;
    const text = value.trim();
    if (text && !list.some(rule => normalize(rule) === normalize(text))) setList([...list, text]);
  };
  const canAddTyped = typed && !list.some(rule => normalize(rule) === normalize(typed)) && list.length < 100;

  return <ConfigPanel id="cargos" title="Cargos excluidos"
    description="Personas que no cuentan como personal objetivo porque no necesitan computadora. Se excluye a quien tenga un cargo que contenga el texto, sin distinguir tildes ni mayúsculas."
    stats={[['Reglas', list.length], ['Personas excluidas', excluded.toLocaleString('es')], ['Personal en nómina', people.length.toLocaleString('es')]]}
    toolbar={<>
      <input type="search" className="hwc-search" placeholder="Buscar o escribir texto" aria-label="Buscar cargo"
        value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && canAddTyped) { add(typed); setQuery(''); } }} />
      <button type="button" className="btn btn-primary" disabled={saving || !canAddTyped}
        onClick={() => { add(typed); setQuery(''); }}>Agregar cargo</button>
    </>}
    dirty={dirty} saving={saving} onSave={async () => {
      const result = await onSave(list);
      if (result) setList(result.excludedPositions);
    }} onDiscard={discard}>
    <div className="hwc-table-wrap"><table className="hwc-table">
      <thead><tr><th scope="col">Cargo excluido</th><th scope="col" className="num">Personas en nómina</th><th scope="col">Acciones</th></tr></thead>
      <tbody>{list.filter(rule => !typed || normalize(rule).includes(normalize(typed))).map(rule => <tr key={rule}>
          <td className="hwc-type-name">{rule}</td>
          <td className="num">{matches(rule).toLocaleString('es')}</td>
          <td className="hwc-actions">
          <button type="button" className="icon-btn" disabled={saving} aria-label={`Volver a contar ${rule}`} title="Quitar de excluidos"
            onClick={() => setList(list.filter(item => item !== rule))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M6 12h12" /></svg>
          </button></td>
        </tr>)}
        {!list.length && <tr><td colSpan={3} className="hwc-muted">Sin cargos excluidos: todo el personal cuenta como objetivo.</td></tr>}</tbody>
    </table></div>
    <details className="hx-position-options"><summary>Cargos disponibles en nómina ({available.length})</summary>
      <div className="hwc-table-wrap"><table className="hwc-table">
        <thead><tr><th scope="col">Cargo</th><th scope="col" className="num">Personas</th><th scope="col">Acciones</th></tr></thead><tbody>
          {available.slice(0, 200).map(([position, count]) => <tr key={position}>
            <td className="hwc-type-name">{position}</td>
            <td className="num">{count.toLocaleString('es')}</td><td className="hwc-actions">
            <button type="button" className="icon-btn" disabled={saving || list.length >= 100} aria-label={`Excluir ${position}`} title="Excluir"
              onClick={() => add(position)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M12 6v12M6 12h12" /></svg>
            </button></td>
          </tr>)}
          {!available.length && !canAddTyped && <tr><td colSpan={3} className="hwc-muted">Sin coincidencias.</td></tr>}
        </tbody></table></div>
    </details>
  </ConfigPanel>;
}
