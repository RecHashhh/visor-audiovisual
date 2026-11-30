import { useState } from 'react';
import { invoiceSummary } from './companies.mjs';
import { shortDate } from './closureModel';

const money = value => value.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Empresa compradora por factura: RIP_TIC no guarda quién compró, y sin esto la compra se atribuye al custodio.
export default function InvoiceCompanies({ items, groups, invoiceCompanies, onSave, saving }) {
  const [assigned, setAssigned] = useState(() => Object.fromEntries(invoiceCompanies.map(row => [row.invoice, row.ruc])));
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState(false);
  const rows = invoiceSummary(items, invoiceCompanies, groups).filter(row =>
    (!query || row.invoice.toLowerCase().includes(query.trim().toLowerCase())) && (!pending || !assigned[row.invoice]));
  const save = () => onSave(Object.entries(assigned).filter(([, ruc]) => ruc).map(([invoice, ruc]) => ({ invoice, ruc })));
  return <section className="hw-config-panel" aria-labelledby="invoice-companies-title">
      <h2 id="invoice-companies-title">Empresa por factura</h2>
      <p>Facturas con equipos sin empresa en RIP_TIC. La empresa elegida cuenta la compra completa, aunque los equipos se reasignen o se den de baja. Si TI registra la empresa en RIP_TIC, manda RIP_TIC.</p>
      <div className="hw-toolbar">
        <input aria-label="Buscar factura" placeholder="Buscar factura" value={query} onChange={event => setQuery(event.target.value)} />
        <label><input type="checkbox" checked={pending} onChange={event => setPending(event.target.checked)} /> Solo sin asignar</label>
      </div>
      <div className="hw-company-rows">
        <table className="hw-invoice-table">
          <thead><tr><th>Factura</th><th>Fecha</th><th>Equipos</th><th>Valor USD</th><th>Hoy figura como</th><th>Empresa compradora</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.invoice}>
            <td>{row.invoice}</td>
            <td>{shortDate(row.date)}</td>
            <td title={row.types}>{row.count}</td>
            <td>{money(row.value)}</td>
            <td>{row.derived}</td>
            <td><select aria-label={`Empresa de la factura ${row.invoice}`} value={assigned[row.invoice] || ''} disabled={saving}
              onChange={event => setAssigned({ ...assigned, [row.invoice]: event.target.value })}>
              <option value="">Sin asignar</option>
              {groups.map(group => <option key={group.ruc} value={group.ruc}>{group.shortName}</option>)}
            </select></td>
          </tr>)}</tbody>
        </table>
        {!rows.length && <p>No hay facturas que coincidan.</p>}
      </div>
      <div className="hw-toolbar">
        <button type="button" className="btn" disabled={saving} onClick={save}>{saving ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="btn" disabled={saving}
          onClick={() => setAssigned(Object.fromEntries(invoiceCompanies.map(row => [row.invoice, row.ruc])))}>Descartar cambios</button>
      </div>
  </section>;
}
