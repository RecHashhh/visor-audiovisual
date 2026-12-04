import { useEffect, useRef, useState } from 'react';
import { useFit } from './useFit';
import ColumnFilter from './ColumnFilter';
import { applyFilters, distinctValues } from './tableFilter';
import { typeLabel } from './v3Metrics';
import { number, usd } from '../../components/charts/HardwareCharts';

// Celdas con más texto que esto se cortan con «…» y muestran el texto completo al pasar el ratón.
const WRAP_AT = 24;
// Encabezados largos: letra un poco menor; nunca se parten en dos líneas.
const LONG_HEAD = 18;

// Fechas ISO con hora (2026-12-03T01:18:16+00:00) se muestran como 2026-12-03 01:18.
const ISO = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const isoDate = text => { const match = typeof text === 'string' && text.match(ISO); return match ? (match[2] === '00:00' ? match[1] : `${match[1]} ${match[2]}`) : text; };

// Anchos que la persona arrastró, por tabla; se recuerdan en este navegador.
const widthsKey = title => `hx-col-widths:${title}`;
const loadWidths = title => { try { return JSON.parse(localStorage.getItem(widthsKey(title))) || {}; } catch { return {}; } };

// La tabla editable de reparaciones comparte los mismos bordes y anchos persistentes.
export function useColumnWidths(title) {
  const [widths, setWidths] = useState(() => loadWidths(title));
  useEffect(() => setWidths(loadWidths(title)), [title]);
  const setWidth = (key, width) => setWidths(previous => {
    const next = { ...previous };
    if (width) next[key] = Math.max(56, Math.min(640, Math.round(width))); else delete next[key];
    try { localStorage.setItem(widthsKey(title), JSON.stringify(next)); } catch { /* sin almacenamiento */ }
    return next;
  });
  const startResize = (event, key) => {
    event.preventDefault();
    const handle = event.currentTarget, start = event.clientX, base = handle.parentElement.offsetWidth;
    const zoom = handle.getBoundingClientRect().width / handle.offsetWidth || 1;
    handle.setPointerCapture(event.pointerId);
    const move = e => setWidth(key, base + (e.clientX - start) / zoom);
    const stop = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', stop); handle.removeEventListener('pointercancel', stop); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', stop); handle.addEventListener('pointercancel', stop);
  };
  return { widths, setWidth, startResize };
}

export function ColumnResize({ label, column, setWidth, startResize }) {
  return <span className="hx-col-resize" role="separator" aria-orientation="vertical" tabIndex={0}
    aria-label={`Ancho de ${label}: arrastra o usa las flechas; doble clic restablece`}
    onPointerDown={event => startResize(event, column)} onDoubleClick={() => setWidth(column, null)}
    onKeyDown={event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      setWidth(column, event.currentTarget.parentElement.offsetWidth + (event.key === 'ArrowRight' ? 16 : -16));
    }} />;
}

// fill: la tabla ocupa el alto restante de la ventana, sin desplazar la página.
export function Table({
  title,
  rows,
  columns,
  filename = 'hardware',
  limit = 100,
  fill = false
}) {
  const [query, setQuery] = useState(''),
    [hiddenColumns, setHiddenColumns] = useState(new Set()),
    [order, setOrder] = useState(null),
    [page, setPage] = useState(0),
    [filters, setFilters] = useState({}),
    [menu, setMenu] = useState(null); // { key, anchor } del filtro de columna abierto
  const { widths, setWidth, startResize } = useColumnWidths(title);
  const scroller = useRef(null);
  // Otra tabla en el mismo lugar: sus filtros no aplican.
  useEffect(() => { setFilters({}); setMenu(null); setOrder(null); setPage(0); setHiddenColumns(new Set()); }, [title]);
  const value = (row, col) => col[2] ? col[2](row) :
    ['value', 'monthlyCost', 'saving'].includes(col[0]) ? usd(row[col[0]]) :
      col[0] === 'type' ? typeLabel(row[col[0]]) : isoDate(row[col[0]] ?? '');
  const searched = rows.filter(row => columns.some(column =>
    String(value(row, column)).toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es'))));
  const filtered = applyFilters(searched, columns, filters, value);
  const activeFilters = columns.filter(c => filters[c[0]]);
  const setFilter = (key, selected) => {
    setFilters(previous => { const next = { ...previous }; if (selected) next[key] = selected; else delete next[key]; return next; });
    setPage(0);
    setMenu(null);
  };
  const menuColumn = menu && columns.find(c => c[0] === menu.key);
  if (order) filtered.sort((a, b) => {
    const col = columns.find(c => c[0] === order.key),
      x = value(a, col),
      y = value(b, col);
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', {
      numeric: true
    })) * order.dir;
  });
  const exportCsv = () => {
    const escape = v => '"' + String(v ?? '').replaceAll('"', '""').replace(/^[=+@-]/, "'$&") + '"';
    const csvRows = [
      columns.map(column => column[1]),
      ...filtered.map(row => columns.map(column => value(row, column))),
    ];
    const csv = csvRows.map(row => row.map(escape).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {
      type: 'text/csv;charset=utf-8'
    }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportExcel = () => {
    // SpreadsheetML de Excel: texto explícito para conservar códigos, ceros y evitar fórmulas.
    const escape = text => String(text ?? '').replace(/[<>&"']/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char])
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    const cells = [columns.map(column => column[1]), ...filtered.map(row => columns.map(column => value(row, column)))];
    const xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Worksheet ss:Name="Hardware"><Table>' + cells.map(row => '<Row>' + row.map(cell =>
        `<Cell><Data ss:Type="String">${escape(cell)}</Data></Cell>`).join('') + '</Row>').join('') + '</Table></Worksheet></Workbook>';
    const url = URL.createObjectURL(new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename + '.xml'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const maxHeight = useFit(scroller, fill, 220, [rows, query, page, order?.key, filters]);
  const pages = Math.max(1, Math.ceil(filtered.length / limit));
  const currentPage = Math.min(page, pages - 1);
  const pageRows = filtered.slice(currentPage * limit, (currentPage + 1) * limit);
  // Columnas sin ningún dato en el resultado: se ocultan en pantalla, el CSV las conserva.
  const shown = columns.filter(c => filters[c[0]] || filtered.some(r => String(value(r, c) ?? '').trim() !== ''));
  const hidden = filtered.length ? columns.filter(c => !shown.includes(c)) : [];
  const visible = (filtered.length ? shown : columns).filter(column => !hiddenColumns.has(column[0]));
  const columnWidths = visible.map(column => widths[column[0]] || Math.min(260, Math.max(88,
    column[1].length * 7 + 48,
    ...pageRows.map(row => Math.min(32, String(value(row, column)).length) * 7 + 20))));
  const wraps = new Set(visible.filter(c => pageRows.some(r => String(value(r, c)).length > WRAP_AT)).map(c => c[0]));
  return <section className={`hw-table-section${fill ? ' hw-table-fill' : ''}`}>
  <div className="hw-toolbar hw-table-head">
    <h3>
      {title}
      <small>
        {number(filtered.length)}
      </small>
    </h3>
    {hidden.length > 0 && <span className="hw-hidden-cols" title={`Sin datos: ${hidden.map(c => c[1]).join(', ')}. El CSV las incluye.`}>
      {hidden.length} columnas vacías ocultas
    </span>}
    {activeFilters.length > 0 && <button type="button" className="hw-colfilter-clear"
      title={`Filtrado por: ${activeFilters.map(c => c[1]).join(', ')}`} onClick={() => { setFilters({}); setPage(0); }}>
      {activeFilters.length === 1 ? `Filtro: ${activeFilters[0][1]}` : `${activeFilters.length} filtros`} ×
    </button>}
    <input aria-label={`Buscar en ${title}`} placeholder="Buscar" value={query} onChange={e => {
        setQuery(e.target.value);
        setPage(0);
      }} />
    <details className="hx-columns"><summary>Columnas</summary><div>
      {columns.map(column => <label key={column[0]}><input type="checkbox" checked={!hiddenColumns.has(column[0])}
        onChange={() => setHiddenColumns(previous => {
          const next = new Set(previous);
          if (next.has(column[0])) next.delete(column[0]); else next.add(column[0]);
          return next;
        })} />{column[1]}</label>)}
    </div></details>
    <span className="hx-table-range">{filtered.length ? currentPage * limit + 1 : 0}–{Math.min((currentPage + 1) * limit, filtered.length)} de {number(filtered.length)}</span>
    <button className="btn" onClick={exportExcel} disabled={!filtered.length}>Exportar Excel</button>
    <button className="btn" onClick={exportCsv} disabled={!filtered.length}>CSV</button>
  </div>
  {filtered.length ? <div className="hw-scroll" ref={scroller} style={fill && maxHeight ? { maxHeight } : undefined}>
      <table className="hw-table" style={{ tableLayout: 'fixed', width: columnWidths.reduce((total, width) => total + width, 0), minWidth: '100%' }}>
        <colgroup>{visible.map((column, index) => <col key={column[0]} style={{ width: columnWidths[index] }} />)}</colgroup>
        <thead>
          <tr>
            {visible.map((c, index) => <th scope="col" key={c[0]} className={c[1].length > LONG_HEAD ? 'hw-th-long' : undefined} title={c[1]}
              style={{ width: columnWidths[index] }}
              aria-sort={order?.key === c[0] ? order.dir === 1 ? 'ascending' : 'descending' : 'none'}>
              <div className="hx-th">
              <button className="hx-th-label" onClick={() => {
                  setOrder({
                    key: c[0],
                    dir: order?.key === c[0] ? -order.dir : 1
                  });
                  setPage(0);
                }}>
                {c[1]}
                {order?.key === c[0] ? order.dir === 1 ? ' ↑' : ' ↓' : ''}
              </button>
              <button type="button" className={`hw-colfilter-btn${filters[c[0]] ? ' active' : ''}`}
                aria-label={`Filtrar ${c[1]}`} aria-haspopup="dialog" aria-expanded={menu?.key === c[0]}
                title={filters[c[0]] ? `Filtrado: ${filters[c[0]].size} valores` : 'Filtrar'}
                onClick={event => { const anchor = event.currentTarget; setMenu(menu?.key === c[0] ? null : { key: c[0], anchor }); }}>
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d={filters[c[0]] ? 'M1.5 2h9L7 6.2V10L5 9V6.2z' : 'M2.5 4.5 6 8l3.5-3.5'} /></svg>
              </button>
              </div>
              <ColumnResize label={c[1]} column={c[0]} setWidth={setWidth} startResize={startResize} />
            </th>)}
          </tr>
        </thead>
        <tbody>
          {pageRows.map((r, i) => <tr key={i}>
            {visible.map(c => { const text = value(r, c); return <td key={c[0]} className={wraps.has(c[0]) ? 'hw-col-wrap' : undefined}
              title={String(text ?? '') || undefined}>
              <span className="hx-cell-cut">{c[3] ? c[3](text) : text}</span>
            </td>; })}
          </tr>)}
        </tbody>
      </table>
    </div> : <p className="hw-empty">Sin registros{activeFilters.length ? ' con estos filtros' : ''}</p>}
  <footer className="hx-table-footer">
    <span role="status">{number(filtered.length)} registros</span>
    <div className="hw-pager" aria-label="Páginas">
      <button className="btn btn-sm" aria-label="Página anterior" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>‹</button>
      <span>{currentPage + 1} / {pages}</span>
      <button className="btn btn-sm" aria-label="Página siguiente" disabled={currentPage + 1 >= pages}
        onClick={() => setPage(currentPage + 1)}>›</button>
    </div>
  </footer>
  {menuColumn && <ColumnFilter key={menu.key} label={menuColumn[1]} anchor={menu.anchor}
    values={distinctValues(applyFilters(searched, columns, filters, value, menu.key), menuColumn, value)}
    selected={filters[menu.key] || null} sort={order?.key === menu.key ? order.dir : 0}
    onSort={dir => { setOrder({ key: menu.key, dir }); setPage(0); setMenu(null); }}
    onApply={selected => setFilter(menu.key, selected)} onClose={() => setMenu(null)} />}
</section>;
}
