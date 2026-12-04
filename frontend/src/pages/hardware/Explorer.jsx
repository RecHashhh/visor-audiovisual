import SearchSelect from '../../components/SearchSelect';
import { DataCard } from './HardwareCard';
import { Table } from './HardwareTable';
import { DIMENSIONS, MEASURES, VALID_DIMENSIONS, explore } from './metrics';

export const INITIAL_VIEW = {
  name: 'Mi vista', measure: 'equipment', dimension: 'type',
  split: '', kind: 'bars', top: 10,
};

export default function Explorer({ config, onChange, data, period, onSave, saving, onDrill }) {
  const dimensions = VALID_DIMENSIONS[config.measure];
  const update = patch => onChange({ ...config, ...patch });
  const rows = explore(data, config, period);
  const series = [...new Set(rows.flatMap(row => Object.keys(row.series || {})))];
  return <section className="hw-panel">
    <h2>{config.id ? 'Editar tarjeta personal' : 'Explorar'}</h2>
    <div className="hw-toolbar hw-explorer">
      <label>
        Nombre
        <input value={config.name} maxLength={120}
          onChange={event => update({ name: event.target.value })} />
      </label>
      <label>
        Medida
        <SearchSelect aria-label="Medida" value={config.measure} onChange={measure => {
          update({ measure, dimension: VALID_DIMENSIONS[measure][0], split: '' });
        }} options={Object.entries(MEASURES).map(([value, label]) => ({ value, label }))} />
      </label>
      <div className="hx-explorer-segment" role="group" aria-label="Agrupar por">
        <span>Agrupar por</span>
        {dimensions.map(value => <button type="button" key={value} aria-pressed={config.dimension === value}
          onClick={() => update({ dimension: value, split: config.split === value ? '' : config.split })}>{DIMENSIONS[value]}</button>)}
      </div>
      <div className="hx-explorer-segment" role="group" aria-label="Separar por">
        <span>Separar por</span>
        {['', ...dimensions.filter(key => key !== config.dimension)].map(value => <button type="button" key={value}
          aria-pressed={config.split === value} onClick={() => update({ split: value })}>{value ? DIMENSIONS[value] : 'Sin separación'}</button>)}
      </div>
      <label>
        Tipo
        <SearchSelect aria-label="Tipo de gráfico" value={config.kind} onChange={kind => update({ kind })} options={[
          ['bars', 'Barras'], ['horizontal', 'Barras horizontales'], ['stacked', 'Apiladas'],
          ['grouped', 'Agrupadas'], ['line', 'Línea'], ['table', 'Tabla'],
        ].map(([value, label]) => ({ value, label }))} />
      </label>
      <label>
        Top N
        <SearchSelect aria-label="Top N" value={config.top} onChange={top => update({ top })}
          options={[0, 5, 10, 20].map(value => ({ value, label: value ? String(value) : 'Todos' }))} />
      </label>
    </div>
    <div className="hw-explorer-preview hx-explorer-grid">
      <DataCard config={config} data={data} period={period}
        onDetail={() => onDrill(config)} onSelect={(label, series) => onDrill(config, label, series)} />
      <Table title="Datos del gráfico" filename="hardware-explorar" rows={rows} columns={[
        ['label', DIMENSIONS[config.dimension]],
        ...series.map(key => [`series-${key}`, key, row => row.series[key] || 0]), ['count', 'Total'],
      ]} />
    </div>
    {onSave && <button type="button" className="btn" disabled={saving || !config.name.trim()}
      onClick={onSave}>
      {config.id ? 'Guardar cambios' : 'Agregar al resumen'}
    </button>}
  </section>;
}
