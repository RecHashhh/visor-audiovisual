import { useState } from 'react';
import SearchSelect from '../../components/SearchSelect';
import { ConfigPanel, keyedRows, useDraft, withoutKeys } from './configKit';
import { consortiumCompanies, companyMatch, companyRecords } from './companies.mjs';

const validRuc = ruc => /^\d{13}$/.test(ruc);

export default function GroupCompanies({ companies, consortia, items, onSave, saving, onDirtyChange }) {
  const consortiumGroups = consortiumCompanies(consortia);
  const [rows, setRows, dirty, discard] = useDraft(companies, onDirtyChange, keyedRows);
  const [ruc, setRuc] = useState('');
  const [shortName, setShortName] = useState('');
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const records = items.flatMap(item => companyRecords(item));
  const known = [...new Map(records.filter(row => row.ruc.length === 13).map(row => [row.ruc, row])).values()]
    .filter(row => !rows.some(group => group.ruc === row.ruc));
  const groups = [...rows, ...consortiumGroups];
  const counts = new Map();
  for (const item of items) for (const group of new Set(companyRecords(item).map(record => companyMatch(record, groups)?.ruc).filter(Boolean)))
    counts.set(group, (counts.get(group) || 0) + 1);
  const unmatched = items.filter(item => !companyRecords(item).some(record => companyMatch(record, groups))).length;
  const rowProblem = (row, index) => !validRuc(row.ruc) ? 'El RUC debe tener 13 dígitos' :
    !row.shortName.trim() ? 'Escribe un nombre corto' :
      rows.findIndex(other => other.ruc === row.ruc) !== index ? 'RUC repetido' :
        rows.findIndex(other => other.shortName.trim().toLowerCase() === row.shortName.trim().toLowerCase()) !== index ? 'Nombre repetido' : '';
  const problems = rows.map(rowProblem);
  const rucProblem = (row, index) => !validRuc(row.ruc) || rows.findIndex(other => other.ruc === row.ruc) !== index;
  const invalid = problems.some(Boolean);
  const set = (index, patch) => setRows(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  const canAdd = validRuc(ruc) && shortName.trim() && !rows.some(row => row.ruc === ruc) && rows.length < 100;

  return <ConfigPanel id="empresas" title="Empresas del grupo"
    description="El RUC identifica a la empresa y el nombre corto se usa en filtros, gráficos y accesos. Los consorcios no tienen RUC en RIP_TIC: se reconocen por el proyecto."
    stats={[['Empresas', rows.length], ['Consorcios', consortiumGroups.length], ['Equipos sin empresa', unmatched.toLocaleString('es'), unmatched ? 'warn' : 'ok']]}
    toolbar={<>
      <input type="search" className="hwc-search" aria-label="Buscar empresa" placeholder="Buscar empresa o RUC" value={query} onChange={event => setQuery(event.target.value)} />
      <button type="button" className="btn btn-primary" aria-expanded={adding} aria-controls="hx-company-add" onClick={() => setAdding(!adding)}>Agregar empresa</button>
    </>}
    dirty={dirty} saving={saving} canSave={!invalid} onSave={async () => {
      const result = await onSave(withoutKeys(rows).map(row => ({ ...row, shortName: row.shortName.trim() })));
      if (result) setRows(keyedRows(result.groupCompanies));
    }}
    onDiscard={discard} problem={dirty && invalid ? 'Revisa las filas marcadas' : ''}>
    <div className="hwc-table-wrap">
      <table className="hwc-table">
        <thead><tr><th scope="col">RUC</th><th scope="col">Razón social</th><th scope="col">Nombre corto</th><th scope="col" className="num">Equipos</th><th scope="col" aria-label="Acciones" /></tr></thead>
        <tbody>
          {rows.map((row, index) => ({ row, index })).filter(({ row }) => `${row.ruc} ${row.shortName}`.toLowerCase().includes(query.trim().toLowerCase())).map(({ row, index }) => <tr key={row._key}>
            <td><input className="mono" value={row.ruc} maxLength={13} inputMode="numeric" aria-label={`RUC de empresa ${index + 1}`}
              disabled={saving} aria-invalid={rucProblem(row, index) || undefined}
              aria-describedby={rucProblem(row, index) ? `${row._key}-error` : undefined}
              onChange={event => set(index, { ruc: event.target.value.replace(/\D/g, '') })} />
              {rucProblem(row, index) && <small id={`${row._key}-error`} className="hwc-field-error">{problems[index]}</small>}</td>
            <td>{records.find(record => record.ruc === row.ruc)?.name || "—"}</td>
            <td><input value={row.shortName} maxLength={80} aria-label={`Nombre corto de empresa ${index + 1}`} disabled={saving}
              aria-invalid={Boolean(problems[index]) && !rucProblem(row, index) || undefined}
              aria-describedby={problems[index] && !rucProblem(row, index) ? `${row._key}-error` : undefined}
              onChange={event => set(index, { shortName: event.target.value })} />
              {problems[index] && !rucProblem(row, index) && <small id={`${row._key}-error`} className="hwc-field-error">{problems[index]}</small>}</td>

            <td className="num">{(counts.get(row.ruc) || 0).toLocaleString('es')}</td>
            <td className="hwc-actions"><button type="button" className="icon-btn icon-btn-danger" disabled={saving}
              aria-label={`Quitar ${row.shortName || 'empresa'}`} title="Quitar" onClick={() => setRows(rows.filter((_, i) => i !== index))}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
            </button></td>
          </tr>)}
          {consortiumGroups.filter(group => `${group.ruc} ${group.shortName}`.toLowerCase().includes(query.trim().toLowerCase())).map(group => <tr key={group.ruc} className="is-fixed">
            <td className="hwc-muted">Por proyecto</td>
            <td>—</td>
            <td>{group.shortName} <span className="hwc-tag">Consorcio</span></td>
            <td className="num">{(counts.get(group.ruc) || 0).toLocaleString('es')}</td>
            <td />
          </tr>)}
        </tbody>
      </table>
    </div>
    {adding && <div id="hx-company-add" className="hwc-add" role="group" aria-label="Agregar empresa">
      <label>Registrada en RIP_TIC
        <SearchSelect floating aria-label="Buscar empresa registrada" value={ruc} placeholder="Buscar razón social o RUC"
          options={known.map(row => ({ value: row.ruc, label: `${row.name} (${row.ruc})` }))}
          onChange={value => { setRuc(value); setShortName(known.find(row => row.ruc === value)?.name || ''); }} />
      </label>
      <label>RUC<input className="mono" value={ruc} maxLength={13} inputMode="numeric" placeholder="13 dígitos"
        onChange={event => setRuc(event.target.value.replace(/\D/g, ''))} /></label>
      <label>Nombre corto<input value={shortName} maxLength={80} placeholder="Ej. GEOFORCE"
        onChange={event => setShortName(event.target.value)} /></label>
      <button type="button" className="btn btn-primary" disabled={saving || !canAdd}
        onClick={() => { setRows([...rows, { _key: crypto.randomUUID(), ruc, shortName: shortName.trim() }]); setRuc(''); setShortName(''); }}>Agregar empresa</button>
    </div>}
  </ConfigPanel>;
}
