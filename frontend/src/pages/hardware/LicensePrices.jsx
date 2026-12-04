import { useState } from 'react';
import { ConfigPanel, useDraft } from './configKit';

const usd = value => value.toLocaleString('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

// Precio de lista de referencia (USD por usuario al mes, compromiso anual) para estimar el costo de licencias.
export default function LicensePrices({ prices, skus, onSave, saving, onDirtyChange }) {
  const [draft, setDraft, dirty, discard] = useDraft(prices, onDirtyChange);
  const [query, setQuery] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);
  const bySku = new Map(skus.map(row => [row.sku, row]));
  const keys = [...new Set([...Object.keys(prices), ...skus.map(row => row.sku)])].filter(Boolean);
  const value = key => (draft[key] === '' || draft[key] == null ? null : Number(draft[key]));
  const cost = key => (value(key) || 0) * (Number(bySku.get(key)?.assigned) || 0);
  const validPrice = key => draft[key] == null || draft[key] === '' ||
    (Number.isFinite(Number(draft[key])) && Number(draft[key]) >= 0 && Number(draft[key]) <= 100000);
  const valid = keys.every(validPrice);
  const savedCost = key => (Number(prices[key]) || 0) * (Number(bySku.get(key)?.assigned) || 0);
  const missing = keys.filter(key => bySku.has(key) && value(key) == null);
  const rows = keys.filter(key => (!onlyMissing || prices[key] == null) &&
    (!query || `${key} ${bySku.get(key)?.license || ''}`.toLowerCase().includes(query.trim().toLowerCase())))
    .sort((a, b) => savedCost(b) - savedCost(a) || a.localeCompare(b));
  const total = keys.reduce((sum, key) => sum + cost(key), 0);

  return <ConfigPanel id="precios" title="Precios de licencias"
    description="Precio de lista de referencia por usuario al mes, con compromiso anual. Se usa para estimar el costo y el ahorro en la pestaña Licencias."
    stats={[['Licencias', keys.length], ['Sin precio', missing.length, missing.length ? 'warn' : 'ok'], ['Costo mensual estimado', usd(total)]]}
    toolbar={<>
      <input type="search" className="hwc-search" placeholder="Buscar licencia" aria-label="Buscar licencia"
        value={query} onChange={event => setQuery(event.target.value)} />
      <label className="hwc-toggle"><input type="checkbox" checked={onlyMissing} onChange={event => setOnlyMissing(event.target.checked)} /> Solo sin precio</label>
    </>}
    dirty={dirty} saving={saving} canSave={valid} problem={valid ? '' : 'Precio entre 0 y 100000'}
    onDiscard={discard} onSave={async () => {
      const result = await onSave(Object.fromEntries(keys.filter(key => value(key) != null).map(key => [key, value(key)])));
      if (result) setDraft(result.licensePrices);
    }}>
    <div className="hwc-table-wrap">
      <table className="hwc-table">
        <thead><tr><th scope="col">Licencia</th><th scope="col">SKU</th><th scope="col" className="num">Compradas</th><th scope="col" className="num">Asignadas</th><th scope="col" className="num">USD por usuario/mes</th><th scope="col" className="num">Costo mensual</th></tr></thead>
        <tbody>{rows.map(key => {
          const sku = bySku.get(key);
          return <tr key={key}>
            <td><span className="hwc-license">{sku?.license || key}</span></td>
            <td className="mono hwc-muted">{key}</td>
            <td className="num">{sku ? (Number(sku.purchased) || 0).toLocaleString('es') : <span className="hwc-muted">Sin datos</span>}</td>
            <td className="num">{sku ? (Number(sku.assigned) || 0).toLocaleString('es') : <span className="hwc-muted">Sin datos</span>}</td>
            <td className="num"><input type="number" min="0" max="100000" step="0.01" className="hwc-price" aria-label={`Precio de ${key}`}
              value={draft[key] ?? ''} placeholder="0,00" disabled={saving}
              aria-invalid={!validPrice(key) || undefined}
              aria-describedby={!validPrice(key) ? `hx-price-${key}-error` : undefined}
              onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
              {!validPrice(key) && <small id={`hx-price-${key}-error`} className="hwc-field-error">Precio entre 0 y 100000</small>}</td>
            <td className="num">{value(key) == null ? <span className="hx-pill hx-pill-warn">Sin precio</span> : usd(cost(key))}</td>
          </tr>;
        })}</tbody>
      </table>
      {!rows.length && <div className="hwc-empty"><h3>Sin coincidencias</h3><p>Cambia la búsqueda o quita el filtro.</p></div>}
    </div>
  </ConfigPanel>;
}
