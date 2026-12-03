import { normalizeSearch } from '../../components/searchSelectUtils.mjs';

export const DEFAULT_GROUP_COMPANIES = [
  { ruc: '1791344154001', shortName: 'RIPCONCIV' },
  { ruc: '0992480440001', shortName: 'GEOFORCE' },
  { ruc: '0993122882001', shortName: 'Consorcio Puente Daule' },
  { ruc: '1792615593001', shortName: 'Urban Projects' },
];
// Consorcios: no tienen RUC en RIP_TIC; el Hub les asigna el equipo por el proyecto (CFMQ = Metro de Quito).
export const CONSORTIUM_COMPANIES = ['CFMQ', 'CONFLUENCIA', 'PPCCPP', 'OBRAS-EC']
  .map(name => ({ ruc: `consorcio:${name}`, shortName: name }));
export const withConsortia = groups => [...groups,
  ...CONSORTIUM_COMPANIES.filter(c => !groups.some(g => g.shortName === c.shortName))];
// Las fotos anteriores solo contienen la razón social. Estas equivalencias exactas
// permiten leerlas hasta que la fuente entregue también el RUC por empresa.
const LEGACY_COMPANIES = [
  ['1791344154001', 'RIPCONCIV CIA. LTDA'],
  ['0992480440001', 'GEOFORCE S.A.'],
  ['0993122882001', 'CONSORCIO PUENTE DAULE - GUAYAQUIL II'],
  ['1792615593001', 'URBAN PROJECTS S.A.'],
  ['0920349388', 'MARTIN LOVATO BALSECA'],
  ['', 'HISPANA DE SEGUROS S.A'],
];
const canonical = text => {
  const key = normalizeSearch(text).replace(/[^a-z0-9]/g, '');
  return key.includes('metrodequito') ? 'cfmq' : key;
};
export const NO_COMPANY = 'Sin empresa';
export const OTHER_COMPANY = 'Otro registro (revisar)';

export function companyRecords(item) {
  const raw = item.companyRecords || item.companies || [];
  return (Array.isArray(raw) ? raw : [raw]).filter(Boolean).map(company => {
    const name = typeof company === 'string' ? company : company.name || company.label || '';
    const legacy = LEGACY_COMPANIES.find(([, label]) => canonical(label) === canonical(name));
    return { name, ruc: String(typeof company === 'object' ? company.ruc || '' : item.companyRuc || legacy?.[0] || '') };
  }).filter(row => row.name && canonical(row.name) !== canonical(NO_COMPANY));
}
export function companyMatch(record, groups) {
  // Sin RUC: nombre igual o que empieza por el nombre corto («RIPCONCIV CIA LTDA» → RIPCONCIV, típico del Excel de nómina).
  return groups.find(group => record.ruc ? group.ruc === record.ruc :
    canonical(record.name).startsWith(canonical(group.shortName)));
}
// keep: qué equipos cuentan en el número junto a cada empresa (p. ej. comprados en el período elegido).
export function companyOptions(items, groups, keep = () => true) {
  const options = groups.map(group => ({ value: group.ruc, label: group.shortName, count: 0 }));
  const none = { value: NO_COMPANY, label: NO_COMPANY, count: 0 };
  const review = new Map();
  items = items.filter(keep);
  for (const item of items) {
    const records = companyRecords(item);
    if (!records.length) none.count++;
    for (const record of new Map(records.map(row => [row.ruc || row.name, row])).values()) {
      const group = companyMatch(record, groups);
      if (group) options.find(option => option.value === group.ruc).count++;
      else {
        const value = `review:${record.ruc || record.name}`;
        if (!review.has(value)) review.set(value, { value, label: record.name, count: 0, group: 'Revisar' });
        review.get(value).count++;
      }
    }
  }
  return [{ value: '', label: 'Todas', count: items.length }, ...options, none, ...review.values()];
}
export const INVOICE_SOURCE = 'Factura (configuración)';
const invoiceKey = value => String(value || '').trim().toLocaleLowerCase('es');
// Empresa compradora: 1) la registrada en RIP_TIC, 2) la que el administrador asignó a la factura,
// 3) la deducida del custodio o del proyecto (consorcio). Así la compra no cambia de empresa al reasignar el equipo.
export function applyInvoiceCompanies(items, invoiceCompanies = [], groups = []) {
  const byInvoice = new Map(invoiceCompanies.map(row => [invoiceKey(row.invoice), row.ruc]));
  if (!byInvoice.size) return items;
  return items.map(item => {
    const group = item.companySource !== 'RIP_TIC' && groups.find(g => g.ruc === byInvoice.get(invoiceKey(item.invoice)));
    return group ? { ...item, companies: [{ name: group.shortName, ruc: group.ruc }], companySource: INVOICE_SOURCE } : item;
  });
}
// Facturas de compra con al menos un equipo sin empresa en RIP_TIC: son las que el administrador puede asignar.
export function invoiceSummary(items, invoiceCompanies = [], groups = []) {
  const assigned = new Map(invoiceCompanies.map(row => [invoiceKey(row.invoice), row.ruc]));
  const invoices = new Map();
  for (const item of items) {
    const invoice = String(item.invoice || '').trim();
    if (!invoice) continue;
    const key = invoiceKey(invoice);
    if (!invoices.has(key)) invoices.set(key, { invoice, date: '', count: 0, value: 0, types: new Set(), registered: 0, derived: new Set() });
    const row = invoices.get(key);
    row.count++;
    row.value += Number(item.value) || 0;
    row.types.add(item.type);
    if (item.purchaseDate && (!row.date || item.purchaseDate < row.date)) row.date = String(item.purchaseDate).slice(0, 10);
    if (item.companySource === 'RIP_TIC') row.registered++;
    else for (const record of companyRecords(item)) row.derived.add(companyMatch(record, groups)?.shortName || record.name);
  }
  return [...invoices.values()].filter(row => row.registered < row.count).map(row => ({
    ...row, types: [...row.types].join(', '), derived: [...row.derived].join(', ') || NO_COMPANY,
    ruc: assigned.get(invoiceKey(row.invoice)) || '',
  })).sort((a, b) => b.date.localeCompare(a.date) || a.invoice.localeCompare(b.invoice));
}

export function prepareCompanies(snapshot, groups, selected = '', invoiceCompanies = []) {
  const items = applyInvoiceCompanies(snapshot.items || [], invoiceCompanies, groups).filter(item => {
    const records = companyRecords(item);
    return !selected || (selected === NO_COMPANY ? !records.length : records.some(record =>
      selected === `review:${record.ruc || record.name}` || companyMatch(record, groups)?.ruc === selected));
  }).map(item => ({ ...item, registeredCompanies: companyRecords(item),
    companies: [...new Set(companyRecords(item).map(record => companyMatch(record, groups)?.shortName || OTHER_COMPANY))],
  }));
  // La nómina puede carecer de RUC; el cruce por asignación sigue disponible.
  const coverage = { ...snapshot.coverage, people: (snapshot.coverage?.people || []).filter(person => {
    if (!selected) return true;
    const records = companyRecords({ companies: person.companies || [person.company || person.empresa] });
    if (!records.length) return items.some(item => item.active && item.cedula === person.cedula);
    return selected === NO_COMPANY ? false : records.some(record =>
      selected === `review:${record.ruc || record.name}` || companyMatch(record, groups)?.ruc === selected);
  }) };
  return { ...snapshot, items, coverage };
}
export function companyQuality(items, groups) {
  // Calidad mide lo registrado en RIP_TIC: la empresa tomada del custodio no cuenta como completa.
  const registered = item => companyRecords(item).length && !['Custodio (nómina)', 'Consorcio (proyecto)'].includes(item.companySource);
  const completed = items.filter(registered).length;
  const invalid = items.flatMap(item => companyRecords(item).filter(record => !companyMatch(record, groups))
    .map(record => ({ ...item, registeredCompany: record.name, ruc: record.ruc || 'No disponible en la foto' })));
  return { completed, total: items.length, percent: items.length ? completed / items.length * 100 : 0, invalid };
}
