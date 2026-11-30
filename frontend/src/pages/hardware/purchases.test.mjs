import test from 'node:test';
import assert from 'node:assert/strict';
import { applyInvoiceCompanies, invoiceSummary, prepareCompanies, withConsortia, DEFAULT_GROUP_COMPANIES } from './companies.mjs';
import { buildData, canonicalType, invoiceRows, itemStatus } from './metrics.js';

const groups = withConsortia(DEFAULT_GROUP_COMPANIES);
const RIPCON = DEFAULT_GROUP_COMPANIES[0].ruc;
// Factura de 4 laptops: una asignada, una en bodega, una dada de baja y una con empresa propia en RIP_TIC.
const items = [
  { id: 1, type: 'LAPTOP', invoice: 'F-1', purchaseDate: '2026-10-22', value: 1000, active: true, cedula: '0911111111', companies: ['2'], companySource: 'Custodio (nómina)' },
  { id: 2, type: 'LAPTOP', invoice: 'F-1', purchaseDate: '2026-10-22', value: 1000, active: true, cedula: '', companies: ['Sin empresa'], companySource: '' },
  { id: 3, type: 'LAPTOP', invoice: 'F-1', purchaseDate: '2026-10-12', value: 1000, active: false, cedula: '', companies: ['CFMQ'], companySource: 'Consorcio (proyecto)' },
  { id: 4, type: 'LAPTOP', invoice: 'F-1', purchaseDate: '2026-10-22', value: 1000, active: true, cedula: '0922222222', companies: [{ name: 'GEOFORCE S.A.', ruc: '0992480440001' }], companySource: 'RIP_TIC' },
  { id: 5, type: 'MOVIL', invoice: 'F-2', purchaseDate: '2026-11-03', value: 300, active: true, cedula: '0933333333', companies: ['CFMQ'], companySource: 'Consorcio (proyecto)' },
];

test('la empresa de la factura reemplaza la deducida, pero no la registrada en RIP_TIC', () => {
  const result = applyInvoiceCompanies(items, [{ invoice: ' f-1 ', ruc: RIPCON }], groups);
  assert.deepEqual(result.slice(0, 3).map(row => row.companies[0].ruc), [RIPCON, RIPCON, RIPCON]);
  assert.equal(result[0].companySource, 'Factura (configuración)');
  assert.equal(result[3].companies[0].ruc, '0992480440001');
  assert.equal(result[4], items[4]);
});

test('el filtro de empresa cuenta la compra completa de la factura, incluidas bodega y bajas', () => {
  const snapshot = prepareCompanies({ items }, groups, RIPCON, [{ invoice: 'F-1', ruc: RIPCON }]);
  assert.deepEqual(snapshot.items.map(row => row.id), [1, 2, 3]);
  const data = buildData(snapshot, {}, []);
  assert.equal(data.equipment.length, 3);
  assert.equal(data.value.reduce((total, row) => total + row.amount, 0), 3000);
});

test('celulares: MOVIL cuenta como CELULAR y entra al tablero', () => {
  assert.equal(canonicalType('MOVIL'), 'CELULAR');
  const data = buildData({ items }, { type: 'CELULAR' }, []);
  assert.deepEqual(data.items.map(row => row.id), [5]);
});

test('estado de la unidad comprada', () => {
  assert.deepEqual(items.slice(0, 3).map(itemStatus), ['Asignado', 'Bodega', 'Baja']);
  assert.equal(itemStatus({ active: true, pendingDisposal: true, cedula: '1' }), 'En proceso de baja');
});

test('compras por factura: una fila con total, fecha más antigua y estados', () => {
  const data = buildData({ items }, {}, []);
  const [f2, f1] = invoiceRows(data.equipment);
  assert.equal(f2.invoice, 'F-2');
  assert.equal(f1.count, 4);
  assert.equal(f1.value, 4000);
  assert.equal(f1.date, '2026-10-12');
  assert.equal(f1.statuses, 'Asignado: 2, Bodega: 1, Baja: 1');
});

test('el diálogo lista las facturas con equipos sin empresa en RIP_TIC y su asignación', () => {
  const rows = invoiceSummary(items, [{ invoice: 'F-2', ruc: 'consorcio:CFMQ' }], groups);
  assert.deepEqual(rows.map(row => row.invoice), ['F-2', 'F-1']);
  assert.equal(rows[0].ruc, 'consorcio:CFMQ');
  assert.equal(rows[1].count, 4);
  assert.match(rows[1].derived, /CFMQ/);
});
