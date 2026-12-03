import test from 'node:test';
import assert from 'node:assert/strict';
import { consortiumCounts, withConsortia, companyRecords, invoiceAdjustedItems, prepareCompanies } from './companies.mjs';
import { hardwareSettings } from './preferences.js';

const groups = [{ ruc: '1111111111111', shortName: 'Empresa A' }, { ruc: '2222222222222', shortName: 'Empresa B' }];
const rules = [
  { shortName: 'ALFA', keywords: ['OBRA DE PRUEBA', 'OTRA OBRA'], requiresConsorcio: true, ruc: 'consorcio:ALFA' },
  { shortName: 'BETA', keywords: ['PUENTE FICTICIO'], requiresConsorcio: false, ruc: groups[1].ruc },
];

test('las reglas configuradas cuentan por proyecto y agregan solo los consorcios propios', () => {
  const items = [
    { ripProject: 'consorcio obra de prueba' }, { ripProject: 'otra obra' },
    { ripProject: 'preconsorcio otra obra' }, { companyInputs: { project: 'Consorcio Otra Obra' } },
    { lastProjectCode: 'P-01', lastProjectName: 'Puente ficticio' },
  ];
  assert.deepEqual(consortiumCounts(items, rules), [2, 1]);
  assert.deepEqual(withConsortia(groups, rules).map(g => g.ruc), [...groups.map(g => g.ruc), 'consorcio:ALFA']);
  assert.deepEqual(withConsortia(groups, []), groups);
});

test('preferencias guardan reglas y respetan las listas vacías explícitas', () => {
  const defaults = hardwareSettings(null);
  assert.equal(defaults.consortia.find(row => row.keywords.includes('METRO DE QUITO')).requiresConsorcio, true);
  const settings = hardwareSettings({ consortia: [], companyAliases: [], equipmentCompanies: [] });
  assert.deepEqual(settings.consortia, []);
  assert.deepEqual(settings.companyAliases, []);
  assert.deepEqual(settings.equipmentCompanies, []);
  assert.deepEqual(hardwareSettings({ consortia: rules }).consortia, rules);
});

test('equivalencias de lectura aceptan parámetros y conservan el RUC explícito', () => {
  const aliases = [{ text: 'Empresa antigua', ruc: groups[1].ruc }];
  assert.equal(companyRecords({ companies: ['EMPRESA ANTIGUA'] }, aliases)[0].ruc, groups[1].ruc);
  assert.equal(companyRecords({ companies: ['EMPRESA ANTIGUA'] }, [])[0].ruc, '');
  assert.equal(companyRecords({ companies: [{ name: 'Empresa antigua', ruc: groups[0].ruc }] }, aliases)[0].ruc, groups[0].ruc);
});

test('una corrección servida por backend conserva empresa frente a la factura en filtros y conteos', () => {
  const corrected = { id: 1, invoice: 'F-PRUEBA', companies: [{ name: 'Empresa B', ruc: groups[1].ruc }], companySource: 'Corrección (configuración)' };
  const derived = { id: 2, invoice: 'F-PRUEBA', companies: ['Empresa B'], companySource: 'Custodio (nómina)' };
  const invoices = [{ invoice: 'F-PRUEBA', ruc: groups[0].ruc }];
  const rows = invoiceAdjustedItems([corrected, derived], invoices, groups);
  assert.equal(rows[0], corrected);
  assert.equal(rows[1].companies[0].ruc, groups[0].ruc);
  const payrollAlias = { ...corrected, companyInvoiceEligible: true };
  assert.equal(invoiceAdjustedItems([payrollAlias], invoices, groups)[0].companies[0].ruc, groups[0].ruc);
  assert.deepEqual(prepareCompanies({ items: [corrected, derived] }, groups, groups[1].ruc, invoices).items.map(i => i.id), [1]);
});
