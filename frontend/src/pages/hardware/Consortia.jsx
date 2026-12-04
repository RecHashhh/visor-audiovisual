import { useState } from 'react';
import SearchSelect from '../../components/SearchSelect';
import { ConfigPanel, keyedRows, useDraft, withoutKeys } from './configKit';
import { companyKey, consortiumCounts } from './companies.mjs';

export default function Consortia({ consortia, groups, items, saving, onSave, onDirtyChange }) {
  const [rows, setRows, dirty, discard] = useDraft(consortia, onDirtyChange, keyedRows);
  const [query, setQuery] = useState('');
  const set = (index, patch) => setRows(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  const counts = consortiumCounts(items, rows);
  const problems = rows.map((row, index) => ({
    name: !companyKey(row.shortName) || row.shortName.trim().length > 60 || rows.findIndex(other => companyKey(other.shortName) === companyKey(row.shortName)) !== index ? 'Escribe un nombre único de hasta 60 caracteres.' : '',
    keywords: !row.keywords.length || row.keywords.length > 30 || row.keywords.some(word => !companyKey(word) || word.trim().length > 120) ? 'Usa de 1 a 30 palabras de hasta 120 caracteres.' : '',
    target: ![...groups.map(g => g.ruc), `consorcio:${row.shortName.trim()}`].includes(row.ruc) ? 'Elige un destino válido.' : '',
  }));
  const invalid = problems.some(problem => Object.values(problem).some(Boolean));
  return <ConfigPanel id="consorcios" title="Consorcios" description="Se reconoce si el proyecto contiene cualquiera de las palabras separadas por coma. La primera regla que coincide gana. «Exige Consorcio» pide también esa palabra completa. El destino puede ser el propio consorcio o una empresa del grupo." dirty={dirty} saving={saving} canSave={!invalid}
    problem={dirty && invalid ? 'Revisa nombres, palabras y destinos' : ''}
    stats={[["Reglas", rows.length], ['Equipos reconocidos', counts.reduce((sum, n) => sum + n, 0)]]}
    onDiscard={discard} onSave={async () => {
      const result = await onSave(withoutKeys(rows).map(row => ({ ...row, shortName: row.shortName.trim(), keywords: row.keywords.map(word => word.trim()) })));
      if (result) setRows(keyedRows(result.consortia));
    }} toolbar={<>
      <input className="hwc-search" type="search" aria-label="Buscar consorcio" placeholder="Buscar consorcio o palabra" value={query} onChange={event => setQuery(event.target.value)} />
      <span className="hwc-spacer" />
      <button type="button" className="btn btn-primary" disabled={saving || rows.length >= 100} onClick={() => { setQuery(''); setRows([...rows,
        { _key: crypto.randomUUID(), shortName: '', keywords: [''], requiresConsorcio: false, ruc: 'consorcio:' }]); }}>Agregar consorcio</button>
    </>}>

    <div className="hwc-table-wrap"><table className="hwc-table hwc-cons-table">
      <thead><tr><th scope="col">Nombre corto</th><th scope="col">Palabras del proyecto</th><th scope="col">Exige Consorcio</th><th scope="col">Destino</th><th scope="col">Equipos</th><th scope="col" /></tr></thead>
      <tbody>{rows.map((row, index) => ({ row, index })).filter(({ row }) => companyKey(`${row.shortName} ${row.keywords.join(' ')}`).includes(companyKey(query))).map(({ row, index }) => <tr key={row._key}>
        <td><input aria-label={`Consorcio ${index + 1}`} maxLength={60} value={row.shortName} disabled={saving}
          aria-invalid={Boolean(problems[index].name) || undefined} aria-describedby={problems[index].name ? `${row._key}-name-error` : undefined}
          onChange={event => set(index, { shortName: event.target.value,
            ruc: row.ruc.startsWith('consorcio:') ? `consorcio:${event.target.value.trim()}` : row.ruc })} />
          {problems[index].name && <small className="hwc-field-error" id={`${row._key}-name-error`}>{problems[index].name}</small>}</td>
        <td><input aria-label={`Palabras de ${row.shortName || index + 1}`} value={row.keywords.join(',')} disabled={saving}
          aria-invalid={Boolean(problems[index].keywords) || undefined} aria-describedby={problems[index].keywords ? `${row._key}-keywords-error` : undefined}
          placeholder="Una o varias, separadas por coma" onChange={event => set(index, { keywords: event.target.value.split(',') })} />
          {problems[index].keywords && <small className="hwc-field-error" id={`${row._key}-keywords-error`}>{problems[index].keywords}</small>}</td>
        <td><input type="checkbox" aria-label={`Exige Consorcio: ${row.shortName || index + 1}`} checked={row.requiresConsorcio}
          disabled={saving} onChange={event => set(index, { requiresConsorcio: event.target.checked })} /></td>
        <td><SearchSelect floating aria-label={`Destino de ${row.shortName || index + 1}`} value={row.ruc} disabled={saving}
          aria-invalid={Boolean(problems[index].target) || undefined} aria-describedby={problems[index].target ? `${row._key}-target-error` : undefined}
          options={[{ value: `consorcio:${row.shortName.trim()}`, label: 'Consorcio propio' },
            ...groups.map(g => ({ value: g.ruc, label: g.shortName }))]} onChange={ruc => set(index, { ruc })} />
          {problems[index].target && <small className="hwc-field-error" id={`${row._key}-target-error`}>{problems[index].target}</small>}</td>
        <td className="num">{counts[index]}</td>
        <td><button type="button" className="btn btn-ghost" disabled={saving} aria-label={`Quitar ${row.shortName || 'consorcio'}`}
          onClick={() => setRows(rows.filter((_, i) => i !== index))}>Quitar</button></td>
      </tr>)}</tbody>
    </table></div>
  </ConfigPanel>;
}
