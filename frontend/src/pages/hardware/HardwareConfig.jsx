import { useState } from 'react';
import EquipmentTypes from './EquipmentTypes';
import ExcludedPositions from './ExcludedPositions';
import GroupCompanies from './GroupCompanies';
import HardwareAccess from './HardwareAccess';
import InvoiceCompanies from './InvoiceCompanies';
import LicensePrices from './LicensePrices.jsx';
import { canonicalType } from './metrics';

const SECTIONS = [
  ['accesos', 'Accesos por empresa'], ['facturas', 'Empresa por factura'], ['empresas', 'Empresas del grupo'],
  ['tipos', 'Tipos de equipo'], ['cargos', 'Cargos excluidos'], ['precios', 'Precios de licencias'],
];

// Engranaje de Hardware: todo lo que parametriza el tablero, en un solo lugar y solo para quien lo administra.
export default function HardwareConfig({ settings, groups, items, skus, saving, onSave }) {
  const [section, setSection] = useState('accesos');
  const board = items.map(item => ({ ...item, type: canonicalType(item.type) }))
    .filter(item => settings.equipmentTypes.includes(item.type));
  return <div className="hw-config">
    <nav className="segmented hw-table-picker" role="tablist" aria-label="Configuración de Hardware">
      {SECTIONS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={section === key}
        className={`segmented-btn ${section === key ? 'active' : ''}`} onClick={() => setSection(key)}>{label}</button>)}
    </nav>
    {section === 'accesos' && <HardwareAccess groups={groups} items={items} />}
    {section === 'facturas' && <InvoiceCompanies items={board} groups={groups} invoiceCompanies={settings.invoiceCompanies}
      saving={saving} onSave={invoiceCompanies => onSave({ invoiceCompanies })} />}
    {section === 'empresas' && <GroupCompanies companies={settings.groupCompanies} items={items} saving={saving}
      onSave={groupCompanies => onSave({ groupCompanies })} />}
    {section === 'tipos' && <EquipmentTypes types={settings.equipmentTypes} items={items} saving={saving}
      onSave={equipmentTypes => onSave({ equipmentTypes })} />}
    {section === 'cargos' && <ExcludedPositions positions={settings.excludedPositions} saving={saving}
      onSave={excludedPositions => onSave({ excludedPositions })} />}
    {section === 'precios' && <LicensePrices prices={settings.licensePrices} skus={skus} saving={saving}
      onSave={licensePrices => onSave({ licensePrices })} />}
  </div>;
}
