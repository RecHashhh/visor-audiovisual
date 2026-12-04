import { useState } from 'react';
import { ConfigPanel, useDraft } from './configKit';
import { invoiceSummary } from './companies.mjs';
import { shortDate } from './closureModel';

const money = value => value.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FILTERS = [['pending', 'Sin asignar'], ['assigned', 'Asignadas'], ['all', 'Todas']];

// Empresa compradora por factura: RIP_TIC no guarda quién compró, y sin esto la compra se atribuye al custodio.
export default function InvoiceCompanies({ items, groups, invoiceCompanies, onSave, saving, onDirtyChange }) {
  const source = Object.fromEntries(invoiceCompanies.map(row => [row.invoice, row.ruc]));
  const [assigned, setAssigned, dirty, discard] = useDraft(source, onDirtyChange);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('pending');
  const [selected, setSelected] = useState([]);
  const [bulk, setBulk] = useState('');

  const all = invoiceSummary(items, invoiceCompanies, groups);
  const isSet = row => Boolean(assigned[row.invoice]);
  // El filtro mira lo guardado: una factura recién asignada sigue a la vista hasta guardar.
  const saved = row => Boolean(source[row.invoice]);
  const rows = all.filter(row => (filter === 'all' || (filter === 'pending' ? !saved(row) : saved(row))) &&
    (!query || row.invoice.toLowerCase().includes(query.trim().toLowerCase())));
  const pending = all.filter(row => !isSet(row));
  const allSelected = rows.length > 0 && rows.every(row => selected.includes(row.invoice));
  const toggle = invoice => setSelected(selected.includes(invoice) ? selected.filter(v => v !== invoice) : [...selected, invoice]);
  const applyBulk = () => {
    setAssigned({ ...assigned, ...Object.fromEntries(selected.map(invoice => [invoice, bulk])) });
    setSelected([]); setBulk('');
  };
  const save = async () => {
    const result = await onSave(Object.entries(assigned).filter(([, ruc]) => ruc).map(([invoice, ruc]) => ({ invoice, ruc })));
    if (result) {
      setAssigned(Object.fromEntries(result.invoiceCompanies.map(row => [row.invoice, row.ruc])));
      setSelected([]); setBulk('');
    }
  };

  return <ConfigPanel id="facturas" title="Empresa por factura"
    description="Facturas con equipos sin empresa en RIP_TIC. La empresa elegida cuenta la compra completa aunque los equipos se reasignen o se den de baja. Si TI registra la empresa en RIP_TIC, manda RIP_TIC."
    stats={[
      ['Por revisar', pending.length, pending.length ? 'warn' : 'ok'],
      ['Asignadas', all.length - pending.length],
      ['USD sin asignar', money(pending.reduce((total, row) => total + row.value, 0))],
    ]}
    toolbar={<>
      <div className="segmented" role="group" aria-label="Filtrar facturas">
        {FILTERS.map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key}
          className={`segmented-btn ${filter === key ? 'active' : ''}`} onClick={() => { setFilter(key); setSelected([]); }}>{label}</button>)}
      </div>
      <input type="search" className="hwc-search" placeholder="Buscar factura" aria-label="Buscar factura"
        value={query} onChange={event => setQuery(event.target.value)} />
      <span className="hwc-spacer" />
      {selected.length > 0 && <div className="hwc-bulk" role="group" aria-label="Asignar facturas seleccionadas">
        <span>{selected.length} seleccionadas</span>
        <select aria-label="Empresa para las seleccionadas" value={bulk} onChange={event => setBulk(event.target.value)}>
          <option value="">Elegir empresa…</option>
          {groups.map(group => <option key={group.ruc} value={group.ruc}>{group.shortName}</option>)}
        </select>
        <button type="button" className="btn" disabled={!bulk || saving} onClick={applyBulk}>Asignar</button>
      </div>}
    </>}
    dirty={dirty} saving={saving} onSave={save} onDiscard={() => { discard(); setSelected([]); }}>
    <div className="hwc-table-wrap hwc-invoices" role="region" aria-label="Facturas por empresa" tabIndex={0}>
      <table className="hwc-table">
        <thead><tr>
          <th scope="col" className="hwc-check"><input type="checkbox" aria-label="Seleccionar todas las facturas visibles" checked={allSelected}
            onChange={() => setSelected(allSelected ? [] : rows.map(row => row.invoice))} /></th>
          <th scope="col">Factura</th><th scope="col">Fecha</th><th scope="col" className="num">Equipos</th><th scope="col" className="num">Valor USD</th>
          <th scope="col">Hoy figura como</th><th scope="col">Empresa compradora</th>
        </tr></thead>
        <tbody>{rows.map(row => {
          const changed = (assigned[row.invoice] || '') !== (source[row.invoice] || '');
          return <tr key={row.invoice} className={selected.includes(row.invoice) ? 'is-selected' : undefined}>
            <td className="hwc-check"><input type="checkbox" aria-label={`Seleccionar factura ${row.invoice}`}
              checked={selected.includes(row.invoice)} onChange={() => toggle(row.invoice)} /></td>
            <td className="mono">{row.invoice}{changed && <span className="hwc-dot" title="Cambio sin guardar" />}</td>
            <td>{shortDate(row.date)}</td>
            <td className="num" title={row.types}>{row.count}<span className="hwc-mobile-only"> {row.count === 1 ? 'equipo' : 'equipos'}</span></td>
            <td className="num">{money(row.value)}</td>
            <td className="hwc-muted">{assigned[row.invoice] ? <s>{row.derived}</s> : row.derived}</td>
            <td><select aria-label={`Empresa de la factura ${row.invoice}`} value={assigned[row.invoice] || ''} disabled={saving}
              className={assigned[row.invoice] ? 'is-set' : 'hx-pending-select'}
              onChange={event => setAssigned({ ...assigned, [row.invoice]: event.target.value })}>
              <option value="">Por revisar</option>
              {groups.map(group => <option key={group.ruc} value={group.ruc}>{group.shortName}</option>)}
            </select></td>
          </tr>;
        })}</tbody>
      </table>
      {!rows.length && <div className="hwc-empty">
        <h3>{filter === 'pending' && !query ? 'Todas las facturas tienen empresa' : 'No hay facturas que coincidan'}</h3>
        <p>{filter === 'pending' && !query ? 'Las compras ya se cuentan por la empresa que compró. Revisa «Asignadas» para cambiar alguna.' :
          'Prueba con otro número o cambia el filtro.'}</p>
      </div>}
    </div>
  </ConfigPanel>;
}
