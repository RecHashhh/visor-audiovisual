import { useEffect, useState } from 'react';
import { ConfigPanel, ConfigSkeleton, Icon, useDraft } from './configKit';
import './HardwareConfig.css';
import { api } from '../../utils/api';
import EquipmentTypes from './EquipmentTypes';
import ExcludedPositions from './ExcludedPositions';
import GroupCompanies from './GroupCompanies';
import HardwareAccess from './HardwareAccess';
import InvoiceCompanies from './InvoiceCompanies';
import LicensePrices from './LicensePrices.jsx';
import Consortia from './Consortia';
import CompanyCorrections from './CompanyCorrections';
import { invoiceSummary } from './companies.mjs';
import { canonicalType } from './metrics';

const GROUPS = [
  ['Acceso y datos', [
    ['accesos', 'Accesos por empresa', 'Quién ve qué empresa o proyecto'],
    ['facturas', 'Empresa por factura', 'Quién compró cada factura'],
    ['empresas', 'Empresas del grupo', 'RUC y nombre corto'],
    ['consorcios', 'Consorcios', 'Reconocimiento por proyecto'],
    ['correcciones', 'Correcciones de empresa', 'Por texto o por equipo'],
  ]],
  ['Tablero', [
    ['tipos', 'Tipos de equipo', 'Qué cuenta en compras y bajas'],
    ['cargos', 'Cargos excluidos', 'Fuera del personal objetivo'],
    ['precios', 'Precios de licencias', 'USD por usuario al mes'],
  ]],
  ['Funciones', [['funciones', 'Funciones opcionales', 'Activar o esconder partes del tablero']]],
];

function OptionalFeatures({ features, saving, onSave, onDirtyChange }) {
  const [draft, setDraft, dirty, discard] = useDraft(features, onDirtyChange);
  return <ConfigPanel id="funciones" title="Funciones opcionales"
    description="Partes del tablero que se pueden esconder sin borrar sus datos."
    dirty={dirty} saving={saving} onSave={() => onSave({ features: draft })} onDiscard={discard}>
    <div className="hx-feature-row">
      <div><b id="hx-personal-cards-label">Mis tarjetas en el Resumen</b>
        <p id="hx-personal-cards-description">Permite guardar vistas de Explorar como tarjetas personales. Al desactivar esta función, las vistas guardadas se conservan.</p></div>
      <span>{draft.personalCards ? 'Activado' : 'Desactivado'}</span>
      <button type="button" className="hx-switch" role="switch" aria-checked={draft.personalCards}
        aria-labelledby="hx-personal-cards-label" aria-describedby="hx-personal-cards-description" disabled={saving}
        onClick={() => setDraft({ ...draft, personalCards: !draft.personalCards })}><span /></button>
    </div>
  </ConfigPanel>;
}

// Engranaje de Hardware: todo lo que parametriza el tablero, en un solo lugar y solo para quien lo administra.
export default function HardwareConfig({ ready, loadError, settings, groups, items, people, skus, saving, onSave, onDirtyChange }) {
  const [section, setSection] = useState('accesos');
  const [dirty, setDirty] = useState(false);
  const [access, setAccess] = useState(null);
  const [accessError, setAccessError] = useState('');
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  useEffect(() => {
    let live = true;
    api.getHardwareAccess().then(data => live && setAccess(data)).catch(failure => live && setAccessError(failure.message));
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const board = items.map(item => ({ ...item, type: canonicalType(item.type) }))
    .filter(item => settings.equipmentTypes.includes(item.type));
  const pendingInvoices = ready ? invoiceSummary(board, settings.invoiceCompanies, groups).filter(row => !row.ruc).length : null;
  const unpriced = skus.filter(row => settings.licensePrices[row.sku] == null).length;
  const counts = {
    accesos: access ? access.rules.length : null,
    facturas: pendingInvoices,
    empresas: settings.groupCompanies.length,
    consorcios: settings.consortia.length,
    correcciones: settings.companyAliases.length + settings.equipmentCompanies.length,
    tipos: settings.equipmentTypes.length,
    cargos: settings.excludedPositions.length,
    precios: unpriced || null,
  };
  const go = next => {
    if (next === section) return;
    if (dirty && !window.confirm('Tienes cambios sin guardar en esta sección. ¿Descartarlos y cambiar de sección?')) return;
    setDirty(false);
    setSection(next);
  };
  const common = { saving, onDirtyChange: setDirty };

  return <div className="hwc hx-admin">
    <nav className="hwc-nav" aria-label="Secciones de configuración">
      {GROUPS.map(([group, sections]) => <div key={group} className="hwc-nav-group">
        <h3>{group}</h3>
        {sections.map(([key, label, hint]) => <button key={key} type="button" className="hwc-nav-item"
          aria-current={section === key ? 'page' : undefined} onClick={() => go(key)}>
          <Icon name={key} />
          <span className="hwc-nav-text"><b>{label}</b><small>{hint}</small></span>
          {counts[key] != null && <span className={`hwc-count${['facturas', 'precios'].includes(key) && counts[key] ? ' is-pending' : ''}`}
            title={key === 'facturas' ? 'Facturas por revisar' : key === 'precios' ? 'Licencias sin precio' : undefined}>
            {counts[key]}
          </span>}
        </button>)}
      </div>)}
    </nav>
    <div className="hwc-main">
      {!ready ? loadError ? <div role="alert" className="hwc-note">{loadError}</div> : <ConfigSkeleton /> : <>
        {section === 'funciones' && <OptionalFeatures {...common} features={settings.features} onSave={onSave} />}
        {section === 'accesos' && <HardwareAccess {...common} access={access} error={accessError} groups={groups} items={items}
          invoiceCompanies={settings.invoiceCompanies} onSaved={setAccess} />}
        {section === 'facturas' && <InvoiceCompanies {...common} items={board} groups={groups}
          invoiceCompanies={settings.invoiceCompanies} onSave={invoiceCompanies => onSave({ invoiceCompanies })} />}
        {section === 'empresas' && <GroupCompanies {...common} companies={settings.groupCompanies} consortia={settings.consortia} items={items}
          onSave={groupCompanies => onSave({ groupCompanies })} />}
        {section === 'consorcios' && <Consortia {...common} consortia={settings.consortia} groups={settings.groupCompanies} items={items}
          onSave={consortia => onSave({ consortia })} />}
        {section === 'correcciones' && <CompanyCorrections {...common} settings={settings} groups={groups} items={items} onSave={onSave} />}
        {section === 'tipos' && <EquipmentTypes {...common} types={settings.equipmentTypes} items={items}
          onSave={equipmentTypes => onSave({ equipmentTypes })} />}
        {section === 'cargos' && <ExcludedPositions {...common} positions={settings.excludedPositions} people={people}
          onSave={excludedPositions => onSave({ excludedPositions })} />}
        {section === 'precios' && <LicensePrices {...common} prices={settings.licensePrices} skus={skus}
          onSave={licensePrices => onSave({ licensePrices })} />}
      </>}
    </div>
  </div>;
}
