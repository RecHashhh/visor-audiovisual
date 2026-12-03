import { normalizeSearch } from '../../components/searchSelectUtils.mjs';

export const DEFAULT_GROUP_COMPANIES = [
  { ruc: '1791344154001', shortName: 'RIPCONCIV' },
  { ruc: '0992480440001', shortName: 'GEOFORCE' },
  { ruc: '0993122882001', shortName: 'Consorcio Puente Daule' },
  { ruc: '1792615593001', shortName: 'Urban Projects' },
];
export const DEFAULT_CONSORTIA = [
  {'shortName': 'CONFLUENCIA', 'keywords': ['CONFLUENCIA'], 'requiresConsorcio': false, 'ruc': 'consorcio:CONFLUENCIA'},
  {'shortName': 'PPCCPP', 'keywords': ['PPCCPP'], 'requiresConsorcio': false, 'ruc': 'consorcio:PPCCPP'},
  {'shortName': 'OBRAS-EC', 'keywords': ['OBRAS EC', 'OBRASEC'], 'requiresConsorcio': false, 'ruc': 'consorcio:OBRAS-EC'},
  {'shortName': 'CFMQ', 'keywords': ['METRO DE QUITO'], 'requiresConsorcio': true, 'ruc': 'consorcio:CFMQ'},
  {'shortName': 'PUENTE DAULE', 'keywords': ['PUENTE DAULE'], 'requiresConsorcio': false, 'ruc': '0993122882001'},
];
export const DEFAULT_COMPANY_ALIASES = [
  {'text': 'RIPCONCIV CIA. LTDA', 'ruc': '1791344154001'},
  {'text': 'GEOFORCE S.A.', 'ruc': '0992480440001'},
  {'text': 'CONSORCIO PUENTE DAULE - GUAYAQUIL II', 'ruc': '0993122882001'},
  {'text': 'URBAN PROJECTS S.A.', 'ruc': '1792615593001'},
];
export const consortiumCompanies = (rules = DEFAULT_CONSORTIA) => [...new Map(rules.filter(row => row.ruc.startsWith('consorcio:'))
  .map(row => [row.ruc, { ruc: row.ruc, shortName: row.shortName }])).values()];
export const withConsortia = (groups, rules = DEFAULT_CONSORTIA) => [...groups,
  ...consortiumCompanies(rules).filter(c => !groups.some(g => g.ruc === c.ruc))];
const canonical = text => {
  return normalizeSearch(text).replace(/[^a-z0-9]/g, '');
};
export const NO_COMPANY = 'Sin empresa';
export const OTHER_COMPANY = 'Otro registro (revisar)';

export function companyRecords(item, aliases = DEFAULT_COMPANY_ALIASES) {
  const raw = item.companyRecords || item.companies || [];
  return (Array.isArray(raw) ? raw : [raw]).filter(Boolean).map(company => {
    const name = typeof company === 'string' ? company : company.name || company.label || '';
    const legacy = aliases.find(row => canonical(row.text) === canonical(name));
    return { name, ruc: String(typeof company === 'object' ? company.ruc || '' : item.companyRuc || legacy?.ruc || '') };
  }).filter(row => row.name && canonical(row.name) !== canonical(NO_COMPANY));
}
export function companyMatch(record, groups, consortia = DEFAULT_CONSORTIA) {
  // Sin RUC: nombre igual o que empieza por el nombre corto («RIPCONCIV CIA LTDA» → RIPCONCIV, típico del Excel de nómina).
  return groups.find(group => record.ruc ? group.ruc === record.ruc :
    canonical(record.name).startsWith(canonical(group.shortName)) || consortia.some(row => row.ruc === group.ruc &&
      row.keywords.some(word => canonical(word) && canonical(record.name).includes(canonical(word)))));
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
    if (item.companySource === 'RIP_TIC' || (item.companySource === 'Corrección (configuración)' && !item.companyInvoiceEligible)) row.registered++;
    else for (const record of companyRecords(item)) row.derived.add(companyMatch(record, groups)?.shortName || record.name);
  }
  return [...invoices.values()].filter(row => row.registered < row.count).map(row => ({
    ...row, types: [...row.types].join(', '), derived: [...row.derived].join(', ') || NO_COMPANY,
    ruc: assigned.get(invoiceKey(row.invoice)) || '',
  })).sort((a, b) => b.date.localeCompare(a.date) || a.invoice.localeCompare(b.invoice));
}

export function prepareCompanies(snapshot, groups, selected = '', invoiceCompanies = []) {
  const items = invoiceAdjustedItems(snapshot.items || [], invoiceCompanies, groups).filter(item => {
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

// Las correcciones explícitas conservan prioridad al presentar facturas configuradas.
export function invoiceAdjustedItems(items, invoices = [], groups = []) {
  const adjusted = applyInvoiceCompanies(items, invoices, groups);
  return adjusted.map((item, index) => items[index].companySource === 'Corrección (configuración)' && !items[index].companyInvoiceEligible ? items[index] : item);
}
export const companyKey = value => normalizeSearch(String(value || '')).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
export const equipmentKeys = item => ['code', 'serial']
  .map(key => companyKey(item[key])).filter(Boolean);
export function consortiumCounts(items, rules = DEFAULT_CONSORTIA) {
  const counts = rules.map(() => 0);
  for (const item of items) {
    const project = companyKey(item.companyInputs?.project || item.ripProject || `${item.lastProjectCode || ''} ${item.lastProjectName || ''}`);
    const index = rules.findIndex(row => (!row.requiresConsorcio || project.split(' ').includes('CONSORCIO')) &&
      row.keywords.some(word => companyKey(word) && project.includes(companyKey(word))));
    if (index >= 0) counts[index]++;
  }
  return counts;
}
