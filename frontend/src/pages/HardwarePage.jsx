import SearchSelect from '../components/SearchSelect';
import PayrollImport from './hardware/PayrollImport';
import { areaStatus } from './hardware/areaStatus';
import HardwareConfig from './hardware/HardwareConfig';
import { addCompanyQuality } from './hardware/companyModel';
import { DEFAULT_GROUP_COMPANIES, invoiceAdjustedItems, companyOptions, prepareCompanies, companyQuality, withConsortia } from './hardware/companies.mjs';
import { useAuthz, hasCap } from '../utils/authz';
import { extendModel } from './hardware/v3Model';
import { DEFAULT_PRICES } from './hardware/licensePrices';
import { hardwareSettings, hardwareViews } from './hardware/preferences';
import { scopeLicenses } from './hardware/licenseScope';
import { typeLabel } from './hardware/v3Metrics';
import Closure from './hardware/Closure.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext } from 'react-router-dom';
import { api } from '../utils/api';
import Help from '../components/Help';
import PeriodControl from './hardware/PeriodControl';
import Explorer, { INITIAL_VIEW } from './hardware/Explorer';
import { DataCard } from './hardware/HardwareCard';
import FixedCard from './hardware/FixedCard';
import SectionKpis, { dateLabel } from './hardware/SectionKpis';
import { Table } from './hardware/HardwareTable';
import { useFit } from './hardware/useFit';
import { hasChartData } from './hardware/cardData';
import {
  availableYears, buildData, buildSectionModel, DEFAULT_EXCLUDED, defaultPeriod, drillFilter,
  canonicalType, dateParts, groupDisposalReasons, HARDWARE_TYPES, parsePeriod, periodParams, periodYears,
} from './hardware/metrics';
import './HardwarePage.css';

const TABS = [
  ['resumen', 'Resumen'], ['estado', 'Estado de equipos'], ['compras', 'Compras'], ['bajas', 'Bajas y vida útil'],
  ['seguros', 'Seguros y garantías'],
  ['personas', 'Personas'], ['licencias', 'Licencias'], ['proyectos', 'Proyectos'],
  ['calidad', 'Calidad de datos'], ['explorar', 'Explorar'], ['cierre', 'Cierre mensual'],
];
const STORAGE_KEY = 'ripcon-hardware-period-v3';

function initialPeriod(snapshot) {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); }
  catch { /* Algunos navegadores impiden el almacenamiento local. */ }
  return parsePeriod(window.location.search, saved, availableYears(snapshot));
}

export default function HardwarePage() {
  const { me } = useAuthz();
  const { setConfigDirty, mayLeave } = useOutletContext();
  const [snapshot, setSnapshot] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [company, setCompany] = useState('');
  const [groupCompanies, setGroupCompanies] = useState(DEFAULT_GROUP_COMPANIES);
  const [invoiceCompanies, setInvoiceCompanies] = useState([]);
  const [companyRules, setCompanyRules] = useState(() => hardwareSettings(null));
  const [equipmentTypes, setEquipmentTypes] = useState(HARDWARE_TYPES);
  const [type, setType] = useState('');
  const [period, setPeriod] = useState(() => defaultPeriod());
  const [tab, setTab] = useState('resumen');
  const [modes, setModes] = useState({});
  const [tableIds, setTableIds] = useState({});
  const [filter, setFilter] = useState(null);
  const [prices, setPrices] = useState(DEFAULT_PRICES);
  const [threshold, setThreshold] = useState(90);
  const [licenseCountry, setLicenseCountry] = useState('');
  const [positions, setPositions] = useState(DEFAULT_EXCLUDED);
  const [views, setViews] = useState([]);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [explorer, setExplorer] = useState(INITIAL_VIEW);
  const [payrollOpen, setPayrollOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(window.innerWidth);
  useEffect(() => {
    const resize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const viewMode = modes[tab] || 'charts';
  // Acceso por empresa o proyecto: el servidor ya entrega solo sus equipos; aquí se acotan pestañas y acciones.
  const scope = me?.hardwareScope || null;
  const hardwareAdmin = Boolean(me?.caps?.manageAccess || me?.caps?.hardwareAdmin);
  // El engranaje de la barra superior (junto a «Módulos») abre la configuración con ?config.
  const location = useLocation();
  const configMode = hardwareAdmin && !scope && new URLSearchParams(location.search).has('config');
  const tabs = scope ? TABS.filter(([key]) => scope.tabs?.includes(key)) : TABS;
  const firstTab = tabs[0]?.[0] || 'resumen';
  const tabHidden = Boolean(scope) && !tabs.some(([key]) => key === tab);
  useEffect(() => { if (tabHidden) setTab(firstTab); }, [tabHidden, firstTab]);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const results = await Promise.allSettled([
        api.getHardware(), api.getHardwareSettings(), api.getHardwareViews(),
      ]);
      if (!live) return;
      const [photo, settings, personal] = results;
      if (photo.status === 'fulfilled') {
        setSnapshot(photo.value);
        setPeriod(initialPeriod(photo.value));
      }
      if (settings.status === 'fulfilled') {
        const next = hardwareSettings(settings.value);
        setCompanyRules(next);
        setPositions(next.excludedPositions);
        setGroupCompanies(next.groupCompanies);
        setInvoiceCompanies(next.invoiceCompanies);
        setEquipmentTypes(next.equipmentTypes);
        setPrices(next.licensePrices);
      }
      if (personal.status === 'fulfilled') setViews(hardwareViews(personal.value));
      setPreferencesReady(settings.status === 'fulfilled');
      setError(results.filter(result => result.status === 'rejected')
        .map(result => result.reason.message).join(' · '));
      setBusy(false);
      // Foto de ayer: se muestra al instante y se renueva en segundo plano, sin bloquear.
      if (photo.status === 'fulfilled' && photo.value?.stale && !scope) {
        setBusy(true);
        try { const next = await api.refreshHardware(); if (live) setSnapshot(next); }
        catch { /* Se queda la foto anterior; «Actualizar ahora» permite reintentar. */ }
        finally { if (live) setBusy(false); }
      }
    };
    load();
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!snapshot) return;
    const params = new URLSearchParams(window.location.search);
    for (const key of ['modo', 'anio', 'a', 'b', 'desde', 'hasta', 'meses']) params.delete(key);
    for (const [key, value] of periodParams(period)) params.set(key, value);
    window.history.replaceState(null, '',
      `${window.location.pathname}?${params}${window.location.hash}`);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(period)); }
    catch { /* La URL sigue funcionando si localStorage está bloqueado. */ }
  }, [period, snapshot]);

  useEffect(() => {
    const restore = () => {
      if (snapshot) setPeriod(initialPeriod(snapshot));
      setFilter(null);
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [snapshot]);

  const update = async () => {
    setBusy(true);
    setError('');
    try {
      const next = await api.refreshHardware();
      setSnapshot(next);
      if (!snapshot) setPeriod(initialPeriod(next));
    } catch (failure) { setError(failure.message); }
    finally {
      setBusy(false);
    }
  };

  // Un solo guardado para todo el engranaje: el servidor mezcla el cambio con lo ya guardado.
  const saveSettings = async patch => {
    setSaving(true);
    setError('');
    try {
      const result = hardwareSettings(await api.saveHardwareSettings({
        ...companyRules, excludedPositions: positions, licensePrices: prices, groupCompanies, invoiceCompanies, equipmentTypes, ...patch,
      }));
      setCompanyRules(result);
      setPositions(result.excludedPositions);
      setPrices(result.licensePrices);
      setGroupCompanies(result.groupCompanies);
      setInvoiceCompanies(result.invoiceCompanies);
      setEquipmentTypes(result.equipmentTypes);
      if (patch.consortia || patch.companyAliases || patch.equipmentCompanies) setSnapshot(await api.getHardware());
      setFilter(null);
      if (patch.groupCompanies) setCompany('');
      if (patch.equipmentTypes) setType('');
      return result;
    } catch (failure) { setError(failure.message); return null; }
    finally { setSaving(false); }
  };

  const saveViews = async next => {
    setSaving(true);
    setError('');
    try {
      const result = await api.saveHardwareViews(next);
      setViews(hardwareViews(result));
      return true;
    } catch (failure) { setError(failure.message); return false; }
    finally { setSaving(false); }
  };
  const saveExplorer = async () => {
    if (!explorer.id && views.length >= 24) {
      setError('Puedes guardar hasta 24 tarjetas personales');
      return;
    }
    const next = { ...explorer, id: explorer.id || crypto.randomUUID() };
    const cards = explorer.id ? views.map(view => view.id === explorer.id ? next : view) :
      [...views, next];
    if (await saveViews(cards)) {
      setTab('resumen');
      setExplorer(INITIAL_VIEW);
    }
  };
  const moveView = (index, step) => {
    const next = [...views];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    saveViews(next);
  };

  const today = new Date();
  const groups = withConsortia(groupCompanies, companyRules.consortia);
  const companySnapshot = prepareCompanies(snapshot || {}, groups, company, invoiceCompanies);
  // Equipos del tablero (tipos depurados) con la empresa por factura aplicada: base del filtro y del diálogo.
  const boardItems = invoiceAdjustedItems(snapshot?.items || [], invoiceCompanies, groups)
    .map(item => ({ ...item, type: canonicalType(item.type) })).filter(item => equipmentTypes.includes(item.type));
  // Una sola empresa y ningún proyecto: entra directo a esa empresa, sin selector.
  const fixedCompany = scope && scope.companies?.length === 1 && !scope.projects?.length ?
    groups.find(group => group.ruc === scope.companies[0]) : null;
  const rawData = groupDisposalReasons(buildData(companySnapshot, { type, types: equipmentTypes, scopedCompany: Boolean(company) || Boolean(scope) }, positions), period);
  const licenseScope = scopeLicenses(companySnapshot, rawData, prices, licenseCountry);
  const data = { ...rawData, allLicenses: rawData.licenses, licenses: licenseScope.paidStock };
  const companyStats = companyQuality(snapshot?.items || [], withConsortia(groupCompanies, companyRules.consortia));
  const model = extendModel(buildSectionModel(snapshot || {}, data, period, filter, today),
    companySnapshot, data, period, filter, prices, threshold, licenseCountry);
  addCompanyQuality(model, companyStats);
  // «Computadoras a recuperar» (personas fuera de nómina con equipo) solo para el Equipo TI y administración.
  const canRecover = Boolean(me?.groups?.includes('equipo-ti') || me?.isAdmin);
  if (!canRecover) {
    model.tables.personas = model.tables.personas.filter(row => row.id !== 'recover');
    model.cards.personas = model.cards.personas.filter(row => row.name !== 'Computadoras a recuperar');
  }
  const drill = (config, label, series) => {
    if (config.detailRows) {
      const rows = config.qualityFields ? config.detailRows.find(row => row.label === label)?.missingRows ||
        config.detailRows.flatMap(row => row.missingRows) : config.detailRows.filter(row =>
          (!label || (Array.isArray(row[config.dimension]) ? row[config.dimension].includes(label) : row[config.dimension] === label)) &&
          (!series || !config.seriesField || row[config.seriesField] === series));
      setTab(config.section);
      setModes(previous => ({ ...previous, [config.section]: 'tables' }));
      setFilter({ label: [label || config.name, config.seriesField && series].filter(Boolean).join(' · '), section: config.section,
        customTable: { id: 'detail', title: config.name, rows, columns: config.detailColumns } });
      return;
    }
    const section = {
      equipment: 'compras', value: 'compras', disposals: 'bajas', requests: 'bajas',
      people: 'personas', licenses: 'licencias', active: 'proyectos',
      age: 'bajas', quality: 'calidad',
    }[config.measure] || tab;
    // «Ver detalle» abre la tabla de la tarjeta, no la última que se miró en esa sección.
    const tableId = config.table || {
      equipment: 'purchases', value: 'purchases', disposals: 'disposals', requests: 'requests',
      people: 'people', licenses: 'licenses', active: 'assignments', age: 'age',
    }[config.measure];
    setTab(section);
    setModes(previous => ({ ...previous, [section]: 'tables' }));
    if (tableId && (model.tables[section] || []).some(table => table.id === tableId))
      setTableIds(ids => ({ ...ids, [section]: tableId }));
    setFilter(drillFilter(config, label, series, period));
  };

  // Indicador → su tabla: una tabla de la sección o filas propias con las columnas de equipos.
  const openKpi = link => {
    const [section, id] = Array.isArray(link) ? link : [link.section];
    setTab(section);
    setModes(previous => ({ ...previous, [section]: 'tables' }));
    if (id) { setFilter(null); setTableIds(ids => ({ ...ids, [section]: id })); return; }
    setFilter({ label: link.title, section, customTable: { id: 'detail', title: link.title, rows: link.rows,
      columns: model.tables.estado?.[0]?.columns || [] } });
  };

  // Tablas de la sección, una a la vez. Los precios se editan en el engranaje.
  const sectionTables = model?.tables?.[tab] || [];
  const activeTable = sectionTables.find(table => table.id === tableIds[tab]) ||
    sectionTables.find(table => table.rows.length) || sectionTables[0];

  // Tablero ajustado a la ventana: las tarjetas reparten el alto libre, sin scroll ni hueco abajo.
  const cardsRef = useRef(null);
  const cardCols = viewportWidth <= 700 ? 1 : viewportWidth <= 1200 ? 2 : 3;
  const visibleCards = (model.cards[tab] || []).filter(config => hasChartData(config, data, period));
  const cardCount = visibleCards.reduce((cells, config) => cells + (config.wide && cardCols > 1 ? 2 : 1), 0);
  const cardRows = Math.max(1, Math.ceil(cardCount / cardCols));
  // Simetría: si la última fila queda incompleta, su última tarjeta se estira hasta el borde (sin hueco vacío).
  const gap = cardCols > 1 ? (cardCols - cardCount % cardCols) % cardCols : 0;
  const fillLast = config => gap ? { ...config, wide: (config.wide && cardCols > 1 ? 2 : 1) + gap } : config;
  const fitCards = !!snapshot && tab !== 'explorar' && !configMode && (tab === 'resumen' || viewMode === 'charts') &&
    cardCols > 1 && !(tab === 'resumen' && companyRules.features.personalCards && views.length);
  const cardsHeight = useFit(cardsRef, fitCards, cardRows * 260 + (cardRows - 1) * 14,
    [tab, viewMode, cardCount, cardCols, company, type, period, filter, busy]);

  // Enlace desde la Mesa: todos los tipos, sin el recorte LAPTOP/CPU/MONITOR del tablero.
  const custodian = new URLSearchParams(window.location.search).get('custodian')?.trim();
  if (custodian) {
    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
    const rows = (snapshot?.items || []).filter(item => normalize(item.cedula) === normalize(custodian) || normalize(item.custodian) === normalize(custodian));
    return <div className="hw-page">
      <div className="hw-toolbar"><h1>Equipos de {rows[0]?.custodian || custodian}</h1>
        {snapshot && <span className="hw-date">Foto al {dateLabel(snapshot.generatedAt)}</span>}
        <button type="button" className="btn" disabled={busy} onClick={() => update()}>{busy ? 'Actualizando…' : 'Actualizar ahora'}</button>
        <a className="btn" href="/hardware">Ver tablero</a>
      </div>
      {error && <div role="alert" className="alert alert-error">{error}</div>}
      {!snapshot ? <p role="status">Cargando…</p> : <Table title={`${rows.length} equipos`} rows={rows} filename="equipos-custodio" fill columns={[
        ['code', 'Código'], ['type', 'Tipo'], ['brand', 'Marca'], ['model', 'Modelo'], ['serial', 'Serie'], ['custodian', 'Custodio'], ['project', 'Proyecto'],
      ]} />}
    </div>;
  }

  return <div className="hw-page hx-page">
    <header className={`hx-page-header${configMode ? ' hx-page-header-sticky' : ''}`}>
      <div className="hx-heading-row">
        <div>
          {configMode && <Link className="hx-back-board" to="/hardware"
            onClick={event => { if (!event.defaultPrevented && !mayLeave()) event.preventDefault(); }}>‹ Volver al tablero</Link>}
          <h1>{configMode ? 'Administración' : tabs.find(([key]) => key === tab)?.[1] || 'Hardware'}</h1>
          <p>{configMode ? 'Reglas que usa el tablero de Hardware · solo administradores' :
            snapshot ? `Foto al ${dateLabel(snapshot.generatedAt)}` : 'Cargando la foto de Hardware…'}</p>
        </div>
        <div className="hx-page-actions">
      {!configMode && !['resumen', 'explorar', 'cierre'].includes(tab) && <div className="hx-view-controls">
        <div className="segmented" role="tablist" aria-label="Vista de sección">
          {[['charts', 'Gráficos'], ['tables', 'Tablas']].map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={viewMode === key}
              className={`segmented-btn ${viewMode === key ? 'active' : ''}`}
              onClick={() => setModes(previous => ({ ...previous, [tab]: key }))}>
              {label}
            </button>
          ))}
        </div>
      </div>}
          {!scope && !configMode && <>
            <button type="button" className="btn" disabled={busy} onClick={() => setPayrollOpen(true)}>Cargar nómina</button>
            <button type="button" className="btn hx-primary" disabled={busy} onClick={() => update()}>
              {busy ? 'Actualizando…' : 'Actualizar ahora'}
            </button>
          </>}
        </div>
      </div>
      {!configMode && <>
      <nav className="segmented hw-tabs" role="tablist" aria-label="Secciones de Hardware">
        {tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key}
          className={`segmented-btn ${tab === key ? 'active' : ''}`}
          onClick={() => { setTab(key); setFilter(null); }}>{label}</button>)}
      </nav>
      </>}
    </header>
    {payrollOpen && <PayrollImport groups={groups} onClose={() => setPayrollOpen(false)} onSaved={next => {
      setSnapshot(next); if (!snapshot) setPeriod(initialPeriod(next));
    }} />}
    {error && <div role="alert" className="alert alert-error">{error}</div>}
    {configMode && <HardwareConfig ready={preferencesReady && Boolean(snapshot)} groups={groups} items={snapshot?.items || []}
      loadError={!busy ? error : ''} onDirtyChange={setConfigDirty}
      people={snapshot?.coverage?.people || []} skus={data.licenseStock || []} saving={saving} onSave={saveSettings}
      settings={{ ...companyRules, excludedPositions: positions, licensePrices: prices, groupCompanies, invoiceCompanies, equipmentTypes }} />}
    {snapshot && !configMode && <>
      {/* El cierre usa su propio mes: empresa, período y tipo no lo afectan. */}
      <div className="hw-toolbar hw-filters" hidden={tab === 'cierre'}>
        {fixedCompany ? <span className="hw-fixed-company">Empresa <b>{fixedCompany.shortName}</b></span> : <label>
          Empresa
          <SearchSelect aria-label="Empresa" value={company} options={companyOptions(boardItems, groups, item =>
            periodYears(period).includes(dateParts(item.purchaseDate)?.year))}
            onChange={value => { setCompany(value); setFilter(null); }} />
        </label>}
        <PeriodControl period={period} years={availableYears(snapshot)} today={today}
          onChange={next => {
            setPeriod(next.mode === 'rango' && next.from > next.to ?
              { ...next, from: next.to, to: next.from } : next);
            setFilter(null);
          }} />
        <label>
          Tipo
          <SearchSelect aria-label="Tipo de equipo" value={type} onChange={value => { setType(value); setFilter(null); }}
            options={[{ value: '', label: 'Todos' }, ...equipmentTypes
              .map(value => ({ value, label: typeLabel(value) }))]} />
        </label>
      {tab === 'licencias' && <>
        <label>País
          <SearchSelect aria-label="País de licencias" value={licenseCountry}
            disabled={!licenseScope.accountsAvailable}
            onChange={value => { setLicenseCountry(value); setFilter(null); }}
            options={[{ value: '', label: 'Todos' }, { value: 'EC', label: 'Ecuador (EC)' },
              { value: 'PE', label: 'Perú (PE)' }, { value: 'other', label: 'Otros/sin dato' }]} />
        </label>
        <label>Inactividad desde
          <SearchSelect aria-label="Inactividad desde" value={threshold} onChange={value => { setThreshold(value); setFilter(null); }}
            options={[30, 60, 90, 180].map(value => ({ value, label: `${value} días` }))} />
        </label>

      </>}
      {filter && <button type="button" className="filter-chip" onClick={() => setFilter(null)}>
        Filtro: {filter.label} ×
      </button>}
        <Help asButton text={[
          'Clic en una barra o en un KPI para abrir su tabla. Enfoca un KPI para consultar su contexto.',
          tab === 'personas' && 'Cada persona cuenta en el primer requisito que le falta: computadora, correo, cuenta activa y licencia.',
          tab === 'licencias' && 'Asignada significa vinculada a una cuenta; no confirma el uso de cada aplicación. La actividad corresponde al último ingreso de la cuenta. El ahorro estimado no duplica alertas y conserva la suite de mayor precio. Compradas y libres solo en inventario global: país Todos, sin filtros de empresa ni tipo.',
          tab === 'calidad' && 'Qué datos faltan en RIP_TIC, para que TI los complete. Arriba, los campos más incompletos. Los gráficos por empresa solo cuentan los equipos con empresa registrada; el resto sale como «Sin empresa» y los ajenos al grupo como «Otro registro (revisar)».',
          tab === 'calidad' && (snapshot.sources?.nomina?.files || []).map(file =>
            `${file.company || 'Carga general'} · ${file.filename} · ${file.uploadedAt ? dateLabel(file.uploadedAt) : 'Sin fecha'} · ${file.people} personas${file.error ? ` · ${file.error}` : ''}`).join('\n'),
        ].filter(Boolean).join('\n')} />
      </div>
      {!areaStatus(snapshot).available && <div className="alert">
        Actualiza la nómina para calcular áreas y cobertura de personas.
      </div>}
      {tab === 'licencias' && snapshot.sources?.graph?.signInError && <p role="status">{snapshot.sources.graph.signInError}</p>}
      {!licenseScope.accountsAvailable && tab === 'licencias' && <div className="hw-license-status" role="status">
        Inventario disponible. Actualiza para consultar quién tiene cada licencia y su último ingreso.
        <button type="button" className="hw-card-link" disabled={busy} onClick={() => update()}>Actualizar datos</button>
      </div>}
      {tab === 'calidad' && <div className="hw-sources">
        {Object.entries(snapshot.sources || {}).map(([key, source]) => (
          <span key={key} className={source.error ? 'hw-source-error' : ''}>
            {key === 'nomina' ? 'Nómina' : key === 'graph' ? 'Microsoft 365' : 'RIP_TIC'}:
            {' '}{source.error || dateLabel(source.generatedAt)}

          </span>
        ))}
      </div>}
      {tab === 'cierre' && !scope && <Closure canEdit={hasCap(me, 'hardware')} />}
      {!['explorar', 'cierre'].includes(tab) && (tab === 'resumen' || viewMode === 'charts') && <>
        <SectionKpis tab={tab} canRecover={canRecover} data={data} period={period} snapshot={snapshot} model={model} onOpen={openKpi} />
        <div className={`hw-cards${fitCards ? ' hw-cards-fit' : ''}`} ref={cardsRef}
          style={fitCards && cardsHeight ? { height: cardsHeight } : undefined}>
          {visibleCards.map((config, index) => (
            <FixedCard key={`${tab}-${index}`} config={index === visibleCards.length - 1 ? fillLast(config) : config} data={data} fit={fitCards}
              period={period} snapshot={snapshot} onDrill={drill} />
          ))}
        </div>
      </>}
      {!['resumen', 'explorar', 'cierre'].includes(tab) && viewMode === 'tables' && <div className="hx-tables-panel">
        {sectionTables.length > 1 && <nav className="segmented hw-table-picker" role="tablist" aria-label="Tablas de la sección">
          {sectionTables.map(table => <button key={table.id} type="button" role="tab"
            aria-selected={table.id === activeTable?.id}
            className={`segmented-btn ${table.id === activeTable?.id ? 'active' : ''} ${table.rows.length ? '' : 'hw-chip-empty'}`}
            onClick={() => setTableIds(ids => ({ ...ids, [tab]: table.id }))}>
            {table.title} <b>{table.rows.length.toLocaleString('es')}</b>
          </button>)}
        </nav>}
        {activeTable && <Table key={activeTable.id} {...activeTable} filename={`hardware-${activeTable.id}`} fill />}
      </div>}
      {tab === 'explorar' && <Explorer config={explorer} onChange={setExplorer}
        data={data} period={period} onDrill={drill} onSave={companyRules.features.personalCards ? saveExplorer : undefined}
        saving={saving || !preferencesReady} />}
      {tab === 'resumen' && companyRules.features.personalCards && views.length > 0 && <section className="hw-personal">
        <div className="hw-toolbar">
          <h2>Mis tarjetas</h2>
          <button type="button" className="btn" disabled={saving || !preferencesReady || !views.length}
            onClick={() => saveViews([])}>Restablecer</button>
        </div>
        <div className="hw-cards">
          {views.map((view, index) => <div key={view.id}>
            <DataCard config={view} data={data} period={period}
              onDetail={() => drill(view)}
              onSelect={(label, series) => drill(view, label, series)} />
            <div className="hw-toolbar hw-card-actions">
              <button type="button" className="hw-card-link" disabled={saving}
                onClick={() => { setExplorer(view); setTab('explorar'); }}>Editar</button>
              <button type="button" className="hw-card-link" disabled={saving}
                onClick={() => saveViews(views.filter(card => card.id !== view.id))}>Quitar</button>
              <button type="button" className="hw-card-link" disabled={saving || index === 0}
                onClick={() => moveView(index, -1)}>Mover ←</button>
              <button type="button" className="hw-card-link" disabled={saving || index === views.length - 1}
                onClick={() => moveView(index, 1)}>Mover →</button>
            </div>
          </div>)}
        </div>
      </section>}
    </>}
    {!snapshot && !busy && !configMode && <p className="hw-empty">
      Aún no hay foto. Actualiza ahora y carga la nómina del mes.
    </p>}
  </div>;
}
