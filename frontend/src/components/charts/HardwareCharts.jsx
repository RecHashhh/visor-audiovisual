import { chartTextLayout, trimLeadingYears, truncateText } from './chartText.mjs';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { typeLabel } from '../../pages/hardware/v3Metrics.js';
import * as d3 from 'd3';

export const number = value => new Intl.NumberFormat('es-CO', {
  maximumFractionDigits: 0,
}).format(value || 0);
export const usd = value => '$' + number(value);
const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Orden fijo validado (scripts/validate_palette.js de la skill dataviz): daltonismo ΔE ≥ 10,
// visión normal ≥ 18 y contraste ≥ 3:1 en oscuro. Tonos suaves, no saturados.
export const PALETTE = [
  '#4a7fd4', '#e07a3f', '#1fa88a', '#d9a21b',
  '#d97aa5', '#2f8f3e', '#7a62d6', '#d9534f',
];
const PALETTE_DARK = ['#5b8ce0', '#e07a3f', '#1fa88a', '#c98f15', '#d97aa5', '#2f9a42', '#8f7ce8', '#e05a5b'];

// Los segmentos entregan etiqueta, serie y registro para abrir el detalle exacto.
export default function HardwareChart({
  data: input, kind = 'horizontal', onSelect, title, ariaLabel, unit = 'number', height = 200, max, fit = false,
}) {
  const [hiddenSeries, setHiddenSeries] = useState(new Set());
  const data = useMemo(() => {
    const visible = hiddenSeries.size ? input.map(row => {
      const entries = Object.entries(row.series || {});
      if (!entries.length) return row;
      const shown = entries.filter(([key]) => !hiddenSeries.has(key));
      return { ...row, series: Object.fromEntries(shown), count: shown.reduce((total, [, value]) => total + value, 0) };
    }) : input;
    return kind === 'horizontal' ? visible : trimLeadingYears(visible);
  }, [input, kind, hiddenSeries]);
  const host = useRef(null);
  const plot = useRef(null);
  // fit: el gráfico toma el alto que le deja su tarjeta (tablero ajustado a la ventana).
  const [plotHeight, setPlotHeight] = useState(null);
  const svg = useRef(null);
  const [width, setWidth] = useState(400);
  const [tip, setTip] = useState(null); // flota sobre el gráfico: no cambia el alto (si lo cambiara, redibuja y tiembla)
  const [theme, setTheme] = useState(0);
  const series = useMemo(() => [...new Set(input.flatMap(row => Object.keys(row.series || {})))], [input]);

  // Se mide antes de pintar: al cambiar de sección el gráfico no aparece primero pequeño y luego crece.
  useLayoutEffect(() => {
    setWidth(Math.max(1, host.current.clientWidth));
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(1, entry.contentRect.width)));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!fit) return undefined;
    setPlotHeight(Math.max(60, Math.floor(plot.current.clientHeight)));
    const observer = new ResizeObserver(([entry]) =>
      setPlotHeight(Math.max(60, Math.floor(entry.contentRect.height))));
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, [fit]);
  const target = fit && plotHeight ? plotHeight : height;

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(value => value + 1));
    observer.observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-theme', 'class', 'style'],
    });
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const root = d3.select(svg.current);
    root.selectAll('*').remove();
    root.style('font-family', 'Manrope, sans-serif');
    setTip(null);
    if (!data.length) return;
    const css = getComputedStyle(host.current);
    const dark = document.documentElement.dataset.theme === 'dark';
    const colors = dark ? PALETTE_DARK : PALETTE;
    const axisColor = css.getPropertyValue('--text-dim').trim() || '#64748b';
    const format = unit === 'usd' ? usd : number;
    const horizontal = ['horizontal', 'funnel'].includes(kind);
    const fullLabel = value => /^[A-Z_ ]+$/.test(String(value)) ? typeLabel(value) : String(value);
    const select = row => onSelect?.(row.label, row.seriesName, row);
    const describe = row => {
      const detail = row.seriesName ? ` · ${row.seriesName}` : '';
      const other = row.tooltipSeries?.[row.seriesName] || row.tooltip;
      return `${row.label}${detail}: ${format(row.count)}${other ? ' · ' + other : ''}`;
    };
    const accessible = selection => selection.attr('tabindex', 0)
      .attr('role', 'button').attr('aria-label', describe)
      .on('mouseenter mousemove focus', (event, row) => {
        const box = host.current.getBoundingClientRect(), zoom = host.current.currentCSSZoom || 1;
        const mark = event.currentTarget.getBoundingClientRect();
        const x = event.clientX ?? mark.left + mark.width / 2, y = event.clientY ?? mark.top;
        setTip({ text: describe(row), x: (x - box.left) / zoom, y: (y - box.top) / zoom, flip: x - box.left > box.width / 2 });
      })
      .on('mouseleave blur', () => setTip(null))
      .on('click', (_, row) => select(row))
      .on('keydown', (event, row) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select(row);
        }
      });
    const ink = css.getPropertyValue('--text').trim() || '#14172b';
    // Barra con el extremo de datos redondeado 4 px y la base recta, apoyada en el eje.
    const barPath = (x, y, w, h, flat = false) => {
      const r = flat ? 0 : Math.max(0, Math.min(4, w / 2, h / 2));
      if (!(w > 0) || !(h > 0)) return '';
      return horizontal ?
        `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z` :
        `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    };
    const fitHeight = Math.max(120, target);

    // Waffle: un cuadro por unidad (persona), color por estado; leyenda con cifras a la derecha.
    if (kind === 'waffle') {
      const total = d3.sum(data, row => row.count) || 1;
      const legendWidth = width >= 360 ? Math.min(300, width * .58) : 0;
      const probe = root.append('text').style('font-size', '11px');
      const measure = value => { probe.text(value); return probe.node().getComputedTextLength(); };
      const legendSpace = legendWidth || width;
      const valueWidth = Math.max(...data.map(row => measure(`${format(row.count)} · ${Math.round(100 * row.count / total)} %`)));
      const textWidth = Math.max(20, legendSpace - valueWidth - 32);
      const lines = data.map(row => {
        const words = `${row.icon ? row.icon + ' ' : ''}${fullLabel(row.label)}`.split(' ');
        const result = [''];
        for (const word of words) {
          const candidate = [result.at(-1), word].filter(Boolean).join(' ');
          if (result.at(-1) && measure(candidate) > textWidth) result.push(word);
          else result[result.length - 1] = candidate;
        }
        return result;
      });
      probe.remove();
      const rowHeights = lines.map(line => Math.max(22, line.length * 14 + 8));
      const legendHeight = d3.sum(rowHeights);
      const waffleHeight = Math.max(fitHeight, legendHeight + (legendWidth ? 4 : 70));
      const gridWidth = width - legendWidth - (legendWidth ? 14 : 0);
      const gridHeight = legendWidth ? waffleHeight - 4 : waffleHeight - legendHeight - 8;
      let cols = Math.max(10, Math.round(Math.sqrt(total * gridWidth / Math.max(40, gridHeight))));
      let size = Math.min(gridWidth / cols, gridHeight / Math.ceil(total / cols));
      while (Math.ceil(total / cols) * size > gridHeight && cols < total) { cols += 1; size = gridWidth / cols; }
      const gap = size > 7 ? 1.5 : 1;
      const cells = data.flatMap(row => d3.range(row.count).map(() => row));
      root.attr('viewBox', `0 0 ${width} ${waffleHeight}`).attr('height', waffleHeight);
      accessible(root.append('g').selectAll('rect').data(cells).join('rect')
        .attr('x', (_, i) => (i % cols) * size).attr('y', (_, i) => Math.floor(i / cols) * size)
        .attr('width', Math.max(1, size - gap)).attr('height', Math.max(1, size - gap)).attr('rx', size > 8 ? 1.5 : 0)
        .attr('fill', row => row.color || colors[data.indexOf(row) % colors.length]))
        .attr('tabindex', (_, i) => i === 0 ? 0 : -1); // un solo punto de tabulación; la leyenda también es navegable
      const legend = root.append('g').attr('transform', legendWidth ?
        `translate(${gridWidth + 14},${Math.max(0, (waffleHeight - legendHeight) / 2)})` :
        `translate(0,${Math.ceil(total / cols) * size + 8})`);
      const item = accessible(legend.selectAll('g').data(data).join('g')
        .attr('transform', (_, i) => `translate(0,${d3.sum(rowHeights.slice(0, i))})`).style('cursor', 'pointer'));
      item.append('title').text(describe);
      item.append('rect').attr('width', 10).attr('height', 10).attr('y', 3).attr('rx', 2)
        .attr('fill', (row, i) => row.color || colors[i % colors.length]);
      item.append('text').attr('x', 16).attr('y', 12).attr('fill', 'currentColor').style('font-size', '11px')
        .each(function (_, index) {
          d3.select(this).selectAll('tspan').data(lines[index]).join('tspan')
            .attr('x', 16).attr('dy', (_, i) => i ? 14 : 0).text(line => line);
        });
      item.append('text').attr('x', (legendWidth || width) - 4).attr('y', 12).attr('text-anchor', 'end')
        .attr('fill', ink).style('font-size', '11px').style('font-weight', 700)
        .text(row => `${format(row.count)} · ${Math.round(100 * row.count / total)} %`);
      return;
    }

    // Calendario: filas (pólizas, garantías) × semanas; intensidad = cantidad que vence esa semana.
    if (kind === 'calendar') {
      // Como el diseño aprobado: 26 semanas en 2 filas de 13, la cifra dentro de cada celda y azul suave.
      const first = data[0]?.weeks || [];
      const weeks = first.map((week, i) => {
        const parts = data.map(row => ({ name: row.label, count: row.weeks[i]?.count || 0 }));
        return { ...week, label: week.week, count: d3.sum(parts, part => part.count),
          tooltip: parts.filter(part => part.count).map(part => `${part.name} ${format(part.count)}`).join(' · ') };
      });
      const cols = Math.min(13, weeks.length || 1), rowsCount = Math.ceil(weeks.length / cols), gap = 4;
      const cellWidth = (width - gap * (cols - 1)) / cols;
      const cellHeight = Math.max(26, Math.min(48, (fitHeight - 22 - gap * (rowsCount - 1)) / rowsCount));
      const height = rowsCount * (cellHeight + gap) + 18;
      const peak = d3.max(weeks, week => week.count) || 1;
      const base = d3.color(css.getPropertyValue('--hx-chart').trim() || '#5a78d1');
      const empty = css.getPropertyValue('--hx-hover').trim() || '#f2f4f7';
      const shade = count => { const tone = base.copy({ opacity: .12 + .43 * count / peak }); return tone + ''; };
      const dayLabel = value => { const [, m, d] = String(value).split('-'); return `${Number(d)} ${MONTHS_SHORT[Number(m) - 1]}`; };
      root.attr('viewBox', `0 0 ${width} ${height}`).attr('height', height);
      const cell = accessible(root.append('g').selectAll('g').data(weeks).join('g')
        .attr('transform', (_, i) => `translate(${(i % cols) * (cellWidth + gap)},${Math.floor(i / cols) * (cellHeight + gap)})`));
      cell.append('rect').attr('width', cellWidth).attr('height', cellHeight).attr('rx', 3)
        .attr('fill', week => week.count ? shade(week.count) : empty)
        .attr('stroke', week => week.count ? base.copy({ opacity: .45 }) + '' : 'var(--hx-divider, #e1e5ec)');
      cell.filter(week => week.count).append('text').attr('x', cellWidth / 2).attr('y', cellHeight / 2 + 4)
        .attr('text-anchor', 'middle').attr('fill', ink).style('font-size', '12px').style('font-weight', 700)
        .text(week => format(week.count));
      if (weeks.length) root.append('g').selectAll('text').data([weeks[0], weeks.at(-1)]).join('text')
        .attr('x', (_, i) => i ? width : 0).attr('y', height - 3).attr('text-anchor', (_, i) => i ? 'end' : 'start')
        .attr('fill', 'currentColor').style('font-size', '11px').text(week => dayLabel(week.week));
      return;
    }
    const probe = root.append('text').style('font-size', '11px').attr('visibility', 'hidden');
    const measure = text => { probe.text(text); return probe.node().getComputedTextLength(); };
    const labels = data.map(row => fullLabel(row.label));
    const layout = chartTextLayout({ width, labels, horizontal, measure, usd: unit === 'usd',
      numbers: data.map(row => format(row.count)) });
    // Las cifras se dibujan a 11 px; reservar su ancho con esa misma fuente.
    probe.style('font-size', '11px');
    const numberWidth = Math.max(0, ...data.map(row => measure(format(row.count))));
    probe.style('font-size', '11px');
    const margin = { top: 12, ...layout,
      right: horizontal ? Math.min(width * .35, numberWidth + 12) : layout.right };
    const chartHeight = Math.max(target, margin.top + margin.bottom + (horizontal ? data.length * (fit ? 14 : 23) : fit ? 60 : 90));
    const w = Math.max(1, width - margin.left - margin.right);
    const h = chartHeight - margin.top - margin.bottom;
    root.attr('viewBox', `0 0 ${width} ${chartHeight}`).attr('height', chartHeight);
    const labelMap = new Map(data.map((row, i) => [row.label, layout.displayed[i]]));
    const label = value => labelMap.get(value) ?? fullLabel(value);
    const g = root.append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);
    const band = d3.scaleBand().domain(data.map(row => row.label))
      .range([0, horizontal ? h : w]).padding(.24);
    const keys = [...new Set(data.flatMap(row => Object.keys(row.series || {})))];
    const grouped = kind === 'grouped';
    const maximum = d3.max(data, row => {
      if (!keys.length) return row.count;
      const values = Object.values(row.series || {});
      return grouped || kind === 'line' ? d3.max(values) : d3.sum(values);
    }) || 1;
    const scale = d3.scaleLinear().domain([0, max || maximum]).nice()
      .range(horizontal ? [0, w] : [h, 0]);
    const axis = (selection, generator) => selection.call(generator)
      .call(node => node.selectAll('text')
        .attr('fill', 'currentColor').style('font-size', '11px'))
      .call(node => node.selectAll('line,path')
        .attr('stroke', axisColor).attr('opacity', .35));
    const ticks = data.map(row => row.label).filter((_, i) => (data.length - 1 - i) % layout.every === 0);
    const tickWidth = Math.max(...scale.ticks(4).map(value => measure(format(value)))) + 12;
    const tickCount = horizontal ? Math.max(1, Math.min(4, Math.floor(w / tickWidth), Math.ceil(maximum))) :
      unit === 'usd' ? 4 : Math.min(4, Math.ceil(maximum));
    probe.remove();
    const xAxis = g.append('g').attr('transform', `translate(0,${h})`);
    axis(xAxis, horizontal ?
      d3.axisBottom(scale).ticks(tickCount).tickFormat(format) :
      d3.axisBottom(band).tickValues(ticks).tickFormat(label).tickSizeOuter(0));
    const yAxis = g.append('g');
    axis(yAxis, horizontal ? d3.axisLeft(band).tickFormat(label).tickSize(0) :
      d3.axisLeft(scale).ticks(tickCount).tickFormat(format));
    (horizontal ? yAxis : xAxis).selectAll('.tick').append('title').text(fullLabel);

    if (!horizontal && layout.rotate) xAxis.selectAll('.tick text')
      .attr('transform', 'rotate(-30)').style('text-anchor', 'end').attr('dx', '-.3em').attr('dy', '.6em');
    if (!horizontal) yAxis.selectAll('.tick text').each(function (value) {
      const text = d3.select(this);
      const full = format(value);
      text.text(truncateText(full, margin.left - 12, candidate => {
        text.text(candidate); return this.getComputedTextLength();
      }));
      text.append('title').text(full);
    });
    if (horizontal) xAxis.selectAll('.tick').filter((_, i, nodes) => i === nodes.length - 1)
      .select('text').style('text-anchor', 'end');



    if (kind === 'line') {
      (keys.length ? keys : ['']).forEach((key, index) => {
        const points = data.map(row => ({
          ...row, count: key ? row.series?.[key] || 0 : row.count, seriesName: key,
        }));
        const color = colors[(key ? series.indexOf(key) : index) % colors.length];
        g.append('path').datum(points).attr('fill', 'none')
          .attr('stroke', color).attr('stroke-width', 2)
          .attr('d', d3.line().x(row => band(row.label) + band.bandwidth() / 2)
            .y(row => scale(row.count)));
        accessible(g.append('g').selectAll('circle').data(points).join('circle')
          .attr('cx', row => band(row.label) + band.bandwidth() / 2)
          .attr('cy', row => scale(row.count)).attr('r', 4).attr('fill', color));
      });
    } else if (grouped && keys.length) {
      const inner = d3.scaleBand().domain(keys).range([0, band.bandwidth()]).padding(.1);
      keys.forEach(key => {
        const points = data.map(row => ({
          ...row, count: row.series?.[key] || 0, seriesName: key,
        }));
        accessible(g.append('g').attr('fill', colors[series.indexOf(key) % colors.length])
          .selectAll('path').data(points).join('path')
          .attr('d', row => barPath(band(row.label) + inner(key), scale(row.count), inner.bandwidth(), h - scale(row.count))));
      });
    } else if (keys.length) {
      const topKey = row => keys.filter(key => (row.series?.[key] || 0) > 0).at(-1); // solo el segmento final se redondea
      const layers = d3.stack().keys(keys)
        .value((row, key) => row.series?.[key] || 0)(data);
      layers.forEach(layer => {
        const points = layer.map(point => ({
          ...point.data, lower: point[0], upper: point[1],
          count: point[1] - point[0], seriesName: layer.key,
        }));
        accessible(g.append('g').attr('fill', colors[series.indexOf(layer.key) % colors.length])
          .selectAll('path').data(points).join('path')
          .attr('d', row => {
            // El hueco pertenece al segmento: 2 px reales, sin contornos sobre el extremo redondeado.
            const length = Math.abs(scale(row.upper) - scale(row.lower));
            const gap = row.lower > 0 ? Math.min(2, length) : 0;
            return horizontal ?
              barPath(scale(row.lower) + gap, band(row.label), length - gap, band.bandwidth(), topKey(row) !== layer.key) :
              barPath(band(row.label), scale(row.upper), band.bandwidth(), length - gap, topKey(row) !== layer.key);
          }));
      });
    } else {
      accessible(g.selectAll('path.hx-bar').data(data).join('path').attr('class', 'hx-bar')
        .attr('fill', (row, index) => row.color ||
          colors[kind === 'funnel' ? index % colors.length : 0])
        .attr('d', row => horizontal ? barPath(0, band(row.label), scale(row.count), band.bandwidth()) :
          barPath(band(row.label), scale(row.count), band.bandwidth(), h - scale(row.count))));
      if (horizontal) g.selectAll('.hw-bar-label').data(data).join('text')
        .attr('class', 'hw-bar-label').attr('x', row => scale(row.count) + 4)
        .attr('y', row => band(row.label) + band.bandwidth() / 2 + 4)
        .attr('fill', 'currentColor').style('font-size', '11px')
        .text(row => {
          const probe = root.append('text').style('font-size', '11px').attr('visibility', 'hidden');
          const text = truncateText(format(row.count), margin.right - 5, value => {
            probe.text(value); return probe.node().getComputedTextLength();
          });
          probe.remove(); return text;
        }).append('title').text(row => format(row.count));
    }
  }, [data, width, kind, onSelect, theme, target, fit, unit, max, series]);

  return <div ref={host} className={`hw-chart${fit ? ' hw-chart-fit' : ''}${kind === 'waffle' ? ' hx-waffle' : ''}`}>
    {title && <h3>{title}</h3>}
    <span className="hx-sr-only" role="img" aria-label={`${ariaLabel || title || 'Gráfico de hardware'}: ${data.map(row => `${row.label}: ${unit === 'usd' ? usd(row.count) : number(row.count)}`).join('; ')}`} />
    <div ref={plot} className="hw-chart-plot">
      <svg ref={svg} height={target} role="group" aria-label={ariaLabel || title || 'Gráfico de hardware'} />
    </div>
    {!data.length && <p className="hw-empty">Sin datos</p>}
    {series.length > 1 && <div className="hw-legend">
      {series.map((key, index) => <button type="button" key={key} title={key} className="hx-legend-toggle"
        aria-pressed={!hiddenSeries.has(key)} onClick={() => setHiddenSeries(previous => {
          const next = new Set(previous);
          if (next.has(key)) next.delete(key); else next.add(key);
          return next;
        })} style={{ '--hw-series': (document.documentElement.dataset.theme === 'dark' ? PALETTE_DARK : PALETTE)[index % PALETTE.length] }}>
        <span>{key === 'LAPTOP' ? 'Laptops' : typeLabel(key)}</span>
      </button>)}
    </div>}
    <div className={`hw-tooltip${tip ? ' hw-tooltip-on' : ''}${tip?.flip ? ' hw-tooltip-flip' : ''}`} role="status"
      style={tip ? { left: tip.x, top: tip.y } : undefined}>{tip?.text}</div>
  </div>;
}

export const PurchaseChart = props => <HardwareChart {...props} kind="bars" unit="usd" />;
export const StackedChart = props => <HardwareChart {...props} kind="stacked" />;
export const FunnelChart = props => <HardwareChart {...props} kind="funnel" />;
export const HorizontalChart = ({ data, ...props }) => (
  <HardwareChart {...props} data={[...data].sort((a, b) => b.count - a.count)} kind="horizontal" />
);
