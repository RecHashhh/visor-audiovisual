import test from 'node:test';
import assert from 'node:assert/strict';
import { columnLetter, payrollConfig, configError, assignColumn } from './payrollMapping.mjs';

test('letras de columnas también después de Z', () => {
  assert.deepEqual([0, 2, 25, 26, 51, 52, 701, 702].map(columnLetter), ['A', 'C', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
});
const sheets = [
  { name: 'Personal', included: true, totalRows: 20, headerRow: 7, firstRow: '8', lastRow: '', columns: { cedula: 2, name: 3 } },
  { name: 'Resumen', included: false, headerRow: 1, firstRow: 2, columns: {} },
];
test('solo incluye hojas seleccionadas y serializa las filas', () => {
  assert.deepEqual(payrollConfig(sheets), { sheets: [{ name: 'Personal', headerRow: 7, firstRow: 8, lastRow: null, columns: { cedula: 2, name: 3 } }] });
  assert.equal(configError(sheets), '');
});
test('errores de obligatorios, rangos y ninguna hoja', () => {
  assert.match(configError([]), /Incluye/);
  assert.match(configError([{ ...sheets[0], columns: { name: 0 } }]), /cédula y nombre/);
  for (const patch of [{ firstRow: 7 }, { lastRow: 5 }, { lastRow: 21 }]) assert.match(configError([{ ...sheets[0], ...patch }]), /filas/);
});
test('una columna solo se asigna a un campo y se puede desasignar', () => {
  const original = { cedula: 0, name: 1, company: 2 };
  assert.deepEqual(assignColumn(original, 'name', '0'), { name: 0, company: 2 });
  assert.deepEqual(assignColumn(original, 'name', ''), { cedula: 0, company: 2 });
  assert.equal(original.name, 1);
});
