import { useEffect, useState } from 'react';
import Modal from '../../components/Modal';
import SearchSelect from '../../components/SearchSelect';
import Help from '../../components/Help';
import { api } from '../../utils/api';
import { PAYROLL_FIELDS, columnLetter, payrollConfig, configError, assignColumn } from './payrollMapping.mjs';
import './PayrollImport.css';

const fileBase64 = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
  reader.readAsDataURL(file);
});

export default function PayrollImport({ groups, onClose, onSaved }) {
  const [step, setStep] = useState(1);
  const [company, setCompany] = useState('');
  const [file, setFile] = useState(null);
  const [base64, setBase64] = useState('');
  const [sheets, setSheets] = useState([]);
  const [active, setActive] = useState('');
  const [loads, setLoads] = useState([]);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remove, setRemove] = useState('');
  useEffect(() => { api.listHardwarePayrolls().then(data => setLoads(data.loads)).catch(failure => setError(failure.message)); }, []);
  const run = async callback => {
    setBusy(true); setError('');
    try { await callback(); } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  };
  const choose = next => {
    if (!next || busy) return;
    if (/\.xls$/i.test(next.name)) { setError('Guarda el archivo como .xlsx'); return; }
    if (!/\.(xlsx|xlsm|csv|txt)$/i.test(next.name) || next.size > 10 * 1024 * 1024) {
      setError('Selecciona un .xlsx, .xlsm o .csv de máximo 10 MB'); return;
    }
    setError(''); setFile(next); setSheets([]); setPreview(null);
  };
  const payload = { base64, filename: file?.name, company, config: payrollConfig(sheets) };
  const sheet = sheets.find(item => item.name === active);
  const patch = values => setSheets(current => current.map(item => item.name === active ? { ...item, ...values } : item));
  const recognize = () => run(async () => {
    if (sheets.length) { setStep(2); return; }
    const encoded = await fileBase64(file);
    const data = await api.analyzeHardwarePayroll({ base64: encoded, filename: file.name });
    setBase64(encoded);
    setSheets(data.sheets.map(item => ({ ...item, included: item.name === data.bestSheet })));
    setActive(data.bestSheet); setStep(2);
  });
  const header = row => run(async () => {
    const data = await api.analyzeHardwarePayroll({ base64, filename: file.name, headerRows: { [active]: row } });
    const next = data.sheets.find(item => item.name === active);
    patch({ columns: next.columns, headerRow: row, firstRow: next.firstRow, lastRow: next.lastRow });
  });
  const validate = () => {
    const message = configError(sheets);
    if (message) { setError(message); return; }
    run(async () => { setPreview(await api.analyzeHardwarePayroll(payload)); setStep(3); });
  };
  const deleteLoad = companyName => run(async () => {
    try { onSaved(await api.deleteHardwarePayroll(companyName)); }
    finally {
      setRemove('');
      setLoads((await api.listHardwarePayrolls()).loads);
    }
  });
  const save = () => run(async () => { onSaved(await api.uploadHardwarePayroll(payload)); onClose(); });
  return <Modal open onClose={busy ? undefined : onClose} title="Cargar nómina" wide footer={<>
    <button className="btn" disabled={busy} onClick={step > 1 ? () => { setStep(step - 1); setError(''); } : onClose}>{step > 1 ? 'Atrás' : 'Cancelar'}</button>
    <button className="btn btn-primary" disabled={busy || (step === 1 && (!file || !company)) || (step === 3 && !preview?.stats.validPeople)}
      onClick={step === 1 ? recognize : step === 2 ? validate : save}>{busy ? 'Procesando…' : step === 3 ? 'Cargar' : 'Continuar'}</button>
  </>}>
    <div className="hw-nom-root" aria-busy={busy}>
      <ol className="hw-nom-steps">{['Archivo', 'Reconocer', 'Confirmar'].map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined}>{index + 1}. {label}</li>)}</ol>
      {error && <div className="alert" role="alert">{error}</div>}
      {step === 1 && <>
        <label className="hw-nom-company" title={company || 'Empresa'}>Empresa <Help text="Esta carga sustituye la nómina general de la empresa seleccionada. Las otras empresas conservan su nómina." />
          <SearchSelect options={groups.map(group => ({ value: group.shortName, label: group.shortName }))} value={company} onChange={setCompany} disabled={busy} aria-label="Empresa de la nómina" />
        </label>
        <label className="hw-nom-drop" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); choose(event.dataTransfer.files[0]); }}>
          <span title={file?.name}>{file?.name || 'Arrastra o elige un archivo'}</span>
          <small>.xlsx · .xlsm · .csv · máximo 10 MB</small>
          <input type="file" accept=".xlsx,.xlsm,.csv,.txt" disabled={busy} onChange={event => choose(event.target.files[0])} aria-label="Archivo de nómina" />
        </label>
        <h3>Cargas por empresa</h3>
        <div className="hw-nom-loads">{!loads.length && <p>Sin cargas por empresa</p>}{loads.map(load => <div className="hw-nom-load" key={load.company}>
          <div><strong title={load.company}>{load.company}</strong><span title={load.filename}>{load.filename || load.error}</span>
            <small>{load.uploadedAt ? new Date(load.uploadedAt).toLocaleDateString('es-EC') : 'Sin fecha'} · {load.stats?.validPeople ?? 0} personas</small></div>
          {remove === load.company ? <div className="hw-nom-actions"><span>¿Quitar carga?</span><button className="btn" disabled={busy} onClick={() => deleteLoad(load.company)}>Sí, quitar</button><button className="btn" disabled={busy} onClick={() => setRemove('')}>Cancelar</button></div> :
            <button className="btn" disabled={busy} onClick={() => setRemove(load.company)}>Quitar</button>}
        </div>)}</div>
      </>}
      {step === 2 && sheet && <>
        <div className="hw-nom-tabs" role="tablist" aria-label="Hojas">{sheets.map(item => <button type="button" role="tab" aria-selected={active === item.name} key={item.name} title={item.name} disabled={busy} onClick={() => setActive(item.name)}>{item.included ? '✓ ' : ''}{item.name}</button>)}</div>
        <div className="hw-nom-controls">
          <label><input type="checkbox" checked={sheet.included} disabled={busy} onChange={event => patch({ included: event.target.checked })} /> Incluir hoja</label>
          <label>Encabezado <input type="number" min="1" max={sheet.totalRows} value={sheet.headerRow} disabled={busy} onChange={event => { const n = Number(event.target.value); if (n >= 1 && n <= sheet.totalRows) header(n); }} /></label>
          <label>Primera fila <input type="number" min={sheet.headerRow + 1} max={sheet.totalRows} value={sheet.firstRow} disabled={busy} onChange={event => patch({ firstRow: event.target.value })} /></label>
          <label>Última fila <input type="number" min={sheet.firstRow} max={sheet.totalRows} placeholder={String(sheet.totalRows)} value={sheet.lastRow} disabled={busy} onChange={event => patch({ lastRow: event.target.value })} /></label>
          <Help text="Haz clic en el número de una fila para usarla como encabezado. Columnas: índices desde A. Deja el fin vacío para leer hasta el final." />
        </div>
        <div className="hw-nom-grid"><table><thead><tr><th scope="col">Fila</th>{Array.from({ length: sheet.totalColumns }, (_, col) => <th scope="col" key={col}>{columnLetter(col)}</th>)}</tr></thead>
          <tbody>{sheet.rows.map((row, i) => <tr key={i} className={sheet.headerRow === i + 1 ? 'hw-nom-header' : ''}>
            <th scope="col"><button type="button" disabled={busy} onClick={() => header(i + 1)} aria-label={`Usar fila ${i + 1} como encabezado`}>{i + 1}</button></th>
            {Array.from({ length: sheet.totalColumns }, (_, col) => <td key={col} title={row[col] || ''}>{row[col]}</td>)}</tr>)}</tbody></table></div>
        <div className="hw-nom-mapping">{PAYROLL_FIELDS.map(([field, label]) => <label key={field} title={sheet.columns[field] === undefined ? 'Sin asignar' : `${columnLetter(sheet.columns[field])} · ${sheet.rows[sheet.headerRow - 1]?.[sheet.columns[field]] || 'Sin título'}`}><span>{label}</span>
          <SearchSelect aria-label={`Columna de ${label}`} value={String(sheet.columns[field] ?? '')} disabled={busy}
            options={[{ value: '', label: 'Sin asignar' }, ...Array.from({ length: sheet.totalColumns }, (_, col) => ({ value: String(col), label: `${columnLetter(col)} · ${sheet.rows[sheet.headerRow - 1]?.[col] || 'Sin título'}` }))]}
            onChange={value => patch({ columns: assignColumn(sheet.columns, field, value) })} />
          <small title={sheet.rows.slice(sheet.firstRow - 1, Number(sheet.firstRow) + 2).map(row => row[sheet.columns[field]]).filter(Boolean).join(' · ')}>{sheet.rows.slice(sheet.firstRow - 1, Number(sheet.firstRow) + 2).map(row => row[sheet.columns[field]]).filter(Boolean).join(' · ') || 'Sin muestra'}</small>
        </label>)}</div>
      </>}
      {step === 3 && preview && <>
        <p className="hw-nom-summary" title={`${company} · ${file.name}`}>{company} · {file.name}</p>
        <div className="hw-nom-stats">{[['validPeople', 'Personas válidas'], ['rowsRead', 'Filas leídas'], ['duplicates', 'Duplicadas'], ['withoutPosition', 'Sin cargo'], ['withoutName', 'Sin nombre'], ['pastExit', 'Salidas pasadas']].map(([key, label]) => <div key={key}><strong>{preview.stats[key]}</strong><span>{label}</span></div>)}</div>
        <details><summary>Cédulas inválidas ({preview.stats.invalidCedulas.length})</summary><div className="hw-nom-invalid">{preview.stats.invalidCedulas.map((item, i) => <p key={i} title={item.value}>{item.sheet} · fila {item.row}: {item.value || 'Vacío'}</p>)}</div></details>
        <h3>Primeras 10 personas <Help text="Las cédulas duplicadas conservan la última fila. Las personas con salida anterior a hoy quedan fuera. Los pasaportes se marcan como otro documento." /></h3>
        <div className="hw-nom-grid hw-nom-sample"><table><thead><tr>{['Documento', 'Nombre', 'Cargo', 'Área', 'Proyecto', 'Empresa'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{preview.sample.map(person => <tr key={person.cedula}>{[person.cedula + (person.documentType ? ' (otro documento)' : ''), person.name, person.position, person.area, person.project.name, person.company].map((value, i) => <td key={i} title={value}>{value || '—'}</td>)}</tr>)}</tbody></table></div>
      </>}
    </div>
  </Modal>;
}
