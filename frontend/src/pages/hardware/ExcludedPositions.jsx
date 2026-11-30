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
    dirty={dirty} saving={saving} onSave={async () => {
      const result = await onSave(list);
      if (result) setList(result.excludedPositions);
    }} onDiscard={discard}>
    <div className="hwc-split">
      <section className="hwc-list" aria-labelledby="positions-out">
        <header><h3 id="positions-out">Excluidos</h3><span className="hwc-muted">personas</span></header>
        <ul>{list.map(rule => <li key={rule}>
          <span className="hwc-type-name">{rule}</span>
          <span className="hwc-type-count">{matches(rule).toLocaleString('es')}</span>
          <button type="button" className="icon-btn" disabled={saving} aria-label={`Volver a contar ${rule}`} title="Quitar de excluidos"
            onClick={() => setList(list.filter(item => item !== rule))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M6 12h12" /></svg>
          </button>
        </li>)}
        {!list.length && <li className="hwc-muted">Sin cargos excluidos: todo el personal cuenta como objetivo.</li>}</ul>
      </section>
      <section className="hwc-list" aria-labelledby="positions-in">
        <header><h3 id="positions-in">Cargos en nómina</h3>
          <input type="search" className="hwc-search" placeholder="Buscar o escribir texto" aria-label="Buscar cargo"
            value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && canAddTyped) { add(typed); setQuery(''); } }} /></header>
        <ul>
          {canAddTyped && <li className="hwc-list-add">
            <span className="hwc-type-name">Excluir todo cargo que contenga «{typed}»<small>{matches(typed)} personas hoy</small></span>
            <span />
            <button type="button" className="icon-btn" disabled={saving} aria-label={`Excluir cargos que contengan ${typed}`}
              title="Agregar regla" onClick={() => { add(typed); setQuery(''); }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M12 6v12M6 12h12" /></svg>
            </button>
          </li>}
          {available.slice(0, 200).map(([position, count]) => <li key={position}>
            <span className="hwc-type-name">{position}</span>
            <span className="hwc-type-count">{count.toLocaleString('es')}</span>
            <button type="button" className="icon-btn" disabled={saving || list.length >= 100} aria-label={`Excluir ${position}`} title="Excluir"
              onClick={() => add(position)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M12 6v12M6 12h12" /></svg>
            </button>
          </li>)}
          {!available.length && !canAddTyped && <li className="hwc-muted">Sin coincidencias.</li>}
        </ul>
      </section>
    </div>
  </ConfigPanel>;
}
