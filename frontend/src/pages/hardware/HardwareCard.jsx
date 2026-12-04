import HardwareChart, { number, usd } from '../../components/charts/HardwareCharts';
import { Table } from './HardwareTable';
import { comparison, explore, periodYears } from './metrics';

export function Card({ title, onDetail, actions, unit, wide = false, children }) {
  // wide: true ocupa 2 columnas; un número ocupa esas columnas (la última tarjeta completa su fila).
  return <section className={`hw-card${wide ? ' hw-card-wide' : ''}`} style={typeof wide === 'number' ? { '--hx-span': wide } : undefined}>
    <header>
      <h3 title={title}>{title}</h3>
      {unit && <span className="hx-card-unit">{unit}</span>}
      {actions}
      {onDetail && <button type="button" className="hw-card-link" onClick={onDetail}>
        Ver tabla
      </button>}
    </header>
    {children}
  </section>;
}

export function Kpi({ title, rows, period, context, value, money = false, percent = false, onOpen, tag }) {
  const metric = rows ? comparison(rows, period) : null;
  const format = money ? usd : percent ? value => `${number(value)} %` : number;
  const labels = {
    'Equipos comprados': 'Comprados', 'Inversión del período': 'Inversión',
    'Valor de compra dado de baja': 'Dado de baja', 'Computadoras asignadas': 'Asignadas',
    'Cobertura de personal': 'Cobertura', 'Con computadora, sin licencia': 'Sin licencia',
    'Ahorro potencial al mes': 'Ahorro / mes', 'Sin asignar (bodega)': 'Bodega',
    'Asignada a persona fuera de nómina': 'Fuera de nómina', 'Estado físico registrado': 'Registrado',
    'Compras sin factura': 'Sin factura', 'Pedidos por entregar': 'Por entregar',
    'Entrega promedio · días': 'Entrega promedio', 'Valor de compra perdido': 'Valor perdido',
    'Computadoras de 5 años o más': '5 años o más', 'Equipos asegurados': 'Asegurados',
    'Valor sin asegurar': 'Sin asegurar', 'Garantías vencen en 90 días': 'Vencen 90 días',
    'Con equipo y requisitos digitales pendientes': 'Requisitos pendientes', 'Computadoras a recuperar': 'A recuperar',
    'Licencias compradas': 'Compradas', 'Licencias asignadas': 'Asignadas', 'Licencias libres': 'Libres',
    'Ahorro potencial mensual': 'Al mes', 'Ahorro potencial anual': 'Al año',
    'Cuentas con actividad desconocida': 'Actividad desconocida', 'Valor de compra vigente': 'Valor vigente',
  };
  const label = labels[title] || title.replace(/^Pólizas vencen en /, 'Vencen ');
  const formatted = !metric && value === null ? 'Sin dato' : format(metric ? metric.total : value);
  const details = [title, tag, context,
    metric?.labels && `vs ${period.a}: ${format(metric.a)} (${metric.delta === null ? 'Sin base de comparación' :
      `${metric.delta > 0 ? '+' : ''}${Math.round(metric.delta)} %`.replace('-', '−')})`,
    metric && period.mode === 'rango' && periodYears(period).length > 1 &&
      `promedio anual ${format(metric.total / periodYears(period).length)}`,
  ].filter(Boolean).join(' · ');
  const Cell = onOpen ? 'button' : 'div';
  return <Cell className="hx-kpi" role={onOpen ? undefined : 'group'} type={onOpen ? 'button' : undefined} tabIndex={onOpen ? undefined : 0}
    title={details} aria-label={`${details}: ${formatted}`} onClick={onOpen}>
    <span aria-hidden="true">{label}</span><strong aria-hidden="true">{formatted}</strong>
  </Cell>;
}

export function DataCard({ config, data, period, onSelect, onDetail, children, fit = false }) {
  const rows = explore(data, config, period);
  const compare = period.mode === 'comparar' &&
    !['people', 'licenses'].includes(config.measure);
  const kind = compare && config.dimension !== 'year' && config.kind !== 'line' ?
    'grouped' : config.kind;
  return <Card title={config.name} unit={config.measure === 'value' ? 'USD' : 'Unidades'} onDetail={onDetail} wide={config.wide}>
    {children}
    {config.kind === 'table' ? <Table title={config.name} rows={rows}
      columns={[
        ['label', 'Grupo'], ['count', 'Total'],
        ['series', 'Detalle', row => Object.entries(row.series)
          .map(([key, value]) => `${key}: ${number(value)}`).join(' · ')],
      ]} /> : <HardwareChart data={rows} ariaLabel={config.name} height={160} kind={kind} fit={fit}
      unit={config.measure === 'value' ? 'usd' : 'number'}
      onSelect={onSelect} />}
    {['company', 'license'].includes(config.dimension) && (
      <small>Un registro puede pertenecer a más de un grupo.</small>
    )}
  </Card>;
}
