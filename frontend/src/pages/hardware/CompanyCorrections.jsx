import { useState } from 'react';
import SearchSelect from '../../components/SearchSelect';
import { ConfigPanel, useDraft } from './configKit';
import { companyKey, companyMatch, companyRecords, equipmentKeys } from './companies.mjs';

export default function CompanyCorrections({ settings, groups, items, saving, onSave, onDirtyChange }) {
  const [draft, setDraft, dirty, discard] = useDraft({ companyAliases: settings.companyAliases, equipmentCompanies: settings.equipmentCompanies }, onDirtyChange);
  const [text, setText] = useState('');
  const [aliasTarget, setAliasTarget] = useState('');
  const [codes, setCodes] = useState('');
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const { companyAliases: aliases, equipmentCompanies: equipment } = draft;
  const options = groups.map(g => ({ value: g.ruc, label: g.shortName }));
  const aliasOptions = [{ value: '', label: 'Sin empresa (usar la siguiente fuente)' }, ...options];
  const review = new Map();
  for (const item of items) for (const row of new Map(companyRecords(item).map(row => [companyKey(row.name), row])).values()) {
    if (!companyMatch(row, groups)) review.set(row.name, (review.get(row.name) || 0) + 1);
  }
  const known = new Set(items.flatMap(equipmentKeys));
  const parsed = [...new Set(codes.split(/[\n,]+/).map(code => code.trim()).filter(Boolean))];
  const used = new Set(equipment.flatMap(row => row.codes.map(companyKey)));
  const duplicates = parsed.some(code => used.has(companyKey(code))) || new Set(parsed.map(companyKey)).size !== parsed.length;
  const unknown = equipment.reduce((sum, row) => sum + row.codes.filter(code => !known.has(companyKey(code))).length, 0);
  const invalid = aliases.some(row => !row.text.trim() || (row.ruc && !groups.some(g => g.ruc === row.ruc))) ||
    equipment.some(row => !groups.some(g => g.ruc === row.ruc));
  const setAliases = companyAliases => setDraft({ ...draft, companyAliases });
  const setEquipment = equipmentCompanies => setDraft({ ...draft, equipmentCompanies });
  return <ConfigPanel id="correcciones" title="Correcciones de empresa" description="Las equivalencias comparan el texto completo sin distinguir tildes, mayúsculas ni puntuación. «Sin empresa» permite usar la siguiente fuente. La corrección por código o serie gana sobre RIP_TIC y la factura. Guardar aplica el cambio de inmediato." dirty={dirty} saving={saving} canSave={!invalid}
    problem={invalid ? 'Revisa los destinos: deben seguir en Empresas o Consorcios' : ''}
    stats={[["Equivalencias", aliases.length], ['Listas por equipo', equipment.length], ['Códigos sin equipo', unknown, unknown ? 'warn' : 'ok']]}
    toolbar={<>
      <input className="hwc-search" type="search" aria-label="Buscar corrección por equipo" placeholder="Buscar código, texto o motivo" value={query} onChange={e => setQuery(e.target.value)} />
      <button type="button" className="btn btn-primary" aria-expanded={adding} onClick={() => setAdding(!adding)}>Agregar corrección</button>
    </>}
    onDiscard={discard} onSave={async () => { const result = await onSave(draft);
      if (result) setDraft({ companyAliases: result.companyAliases, equipmentCompanies: result.equipmentCompanies }); }}>

    <h3>Equivalencias por texto</h3>
    {adding && <><div className="hwc-fix-suggestions">{[...review].sort((a, b) => b[1] - a[1]).map(([name, count]) =>
      <button type="button" key={name} className="btn btn-ghost" disabled={saving} onClick={() => setText(name)}>{name} <b>{count}</b></button>)}</div>
    <div className="hwc-add hwc-fix-add">
      <label>Texto de empresa<input value={text} maxLength={120} onChange={e => setText(e.target.value)} placeholder="Tal como llega de la fuente" /></label>
      <label>Empresa<SearchSelect floating aria-label="Destino de la equivalencia" options={aliasOptions} value={aliasTarget} onChange={setAliasTarget} /></label>
      <button type="button" className="btn btn-primary" disabled={saving || aliases.length >= 2000 || !companyKey(text) || aliases.some(row => companyKey(row.text).replaceAll(' ', '') === companyKey(text).replaceAll(' ', ''))}
        onClick={() => { setAliases([...aliases, { text: text.trim(), ruc: aliasTarget }]); setText(''); }}>Agregar equivalencia</button>
    </div></>}
    <div className="hwc-table-wrap"><table className="hwc-table hwc-fix-table"><thead><tr><th scope="col">Texto de origen</th><th scope="col">Destino</th><th scope="col" /></tr></thead>
      <tbody>{aliases.map((row, index) => ({ row, index })).filter(({ row }) => companyKey(row.text).includes(companyKey(query))).map(({ row, index }) => <tr key={row.text}><td>{row.text}</td><td>
        <SearchSelect floating aria-label={`Destino de ${row.text}`} options={aliasOptions} value={row.ruc} disabled={saving}
          aria-invalid={Boolean(row.ruc && !groups.some(g => g.ruc === row.ruc)) || undefined}
          aria-describedby={row.ruc && !groups.some(g => g.ruc === row.ruc) ? `hx-alias-${index}-error` : undefined}
          onChange={ruc => setAliases(aliases.map((r, i) => i === index ? { ...r, ruc } : r))} />
        {row.ruc && !groups.some(g => g.ruc === row.ruc) && <small id={`hx-alias-${index}-error`} className="hwc-field-error">Elige una empresa o consorcio vigente.</small>}</td><td>
        <button type="button" className="btn btn-ghost" disabled={saving} aria-label={`Quitar equivalencia ${row.text}`}
          onClick={() => setAliases(aliases.filter((_, i) => i !== index))}>Quitar</button></td></tr>)}</tbody>
    </table></div>
    <h3>Por equipo</h3>
    {adding && <div className="hwc-add hwc-fix-add">
      <label>Códigos o series<textarea aria-label="Códigos o series" value={codes} aria-invalid={duplicates || undefined} aria-describedby={duplicates ? 'hx-codes-error' : undefined} onChange={e => setCodes(e.target.value)} placeholder="Uno por línea o separados por coma" /></label>
      <label>Empresa<SearchSelect floating aria-label="Empresa de los equipos" options={options} value={target} onChange={setTarget} emptyLabel="Elegir empresa" /></label>
      <label>Motivo<input value={reason} maxLength={160} onChange={e => setReason(e.target.value)} /></label>
      <button type="button" className="btn btn-primary" disabled={saving || equipment.length >= 2000 || !parsed.length || parsed.length > 5000 || parsed.some(c => c.length > 100 || !companyKey(c)) || duplicates || !target || !reason.trim()}
        onClick={() => { setEquipment([...equipment, { codes: parsed, ruc: target, reason: reason.trim() }]); setCodes(''); setReason(''); }}>Agregar corrección</button>
    </div>}
    {duplicates && <p id="hx-codes-error" role="alert" className="hwc-field-error">Hay códigos o series repetidos en las correcciones.</p>}
    <div className="hwc-table-wrap"><table className="hwc-table hwc-fix-table"><thead><tr><th scope="col">Códigos o series</th><th scope="col">Empresa</th><th scope="col">Motivo</th><th scope="col">Sin equipo</th><th scope="col" /></tr></thead>
      <tbody>{equipment.map((row, index) => ({ row, index })).filter(({ row }) => companyKey(`${row.codes.join(' ')} ${row.reason} ${groups.find(g => g.ruc === row.ruc)?.shortName || ''}`).includes(companyKey(query)))
        .map(({ row, index }) => <tr key={index}><td className="hwc-fix-codes">{row.codes.join(', ')}</td><td>{groups.find(g => g.ruc === row.ruc)?.shortName || row.ruc}</td>
          <td>{row.reason}</td><td className="num">{row.codes.filter(code => !known.has(companyKey(code))).length}</td><td>
            <button type="button" className="btn btn-ghost" disabled={saving} aria-label={`Quitar corrección ${index + 1}`}
              onClick={() => setEquipment(equipment.filter((_, i) => i !== index))}>Quitar</button></td></tr>)}</tbody>
    </table></div>
  </ConfigPanel>;
}
