export const PAYROLL_FIELDS = [
  ['cedula', 'Cédula *'], ['name', 'Nombres *'], ['lastName', 'Apellidos'], ['position', 'Cargo'],
  ['startDate', 'Ingreso'], ['endDate', 'Salida'], ['project', 'Proyecto'], ['area', 'Área'],
  ['costCenter', 'Centro de costo'], ['company', 'Empresa'], ['email', 'Correo'],
];
export function columnLetter(index) {
  let result = '';
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) result = String.fromCharCode(65 + (value - 1) % 26) + result;
  return result;
}
export function payrollConfig(sheets) {
  return { sheets: sheets.filter(sheet => sheet.included).map(({ name, headerRow, firstRow, lastRow, columns }) =>
    ({ name, headerRow: Number(headerRow), firstRow: Number(firstRow), lastRow: lastRow === '' ? null : Number(lastRow), columns })) };
}
export function configError(sheets) {
  const selected = sheets.filter(sheet => sheet.included);
  if (!selected.length) return 'Incluye al menos una hoja';
  for (const sheet of selected) {
    if (sheet.columns.cedula === undefined || sheet.columns.name === undefined) return `Asigna cédula y nombre en ${sheet.name}`;
    if (!(Number(sheet.firstRow) > sheet.headerRow && Number(sheet.firstRow) <= (Number(sheet.lastRow) || sheet.totalRows) && (Number(sheet.lastRow) || sheet.totalRows) <= sheet.totalRows)) return `Revisa las filas de ${sheet.name}`;
  }
  return '';
}
export function assignColumn(columns, field, value) {
  const next = Object.fromEntries(Object.entries(columns).filter(([key, col]) => key !== field && String(col) !== value));
  if (value !== '') next[field] = Number(value);
  return next;
}
