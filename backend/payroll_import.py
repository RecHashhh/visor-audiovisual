"""Reconocimiento y validación de nóminas; filas desde 1 y columnas desde 0."""
import csv
import re
from datetime import date, datetime
from io import BytesIO, StringIO
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.utils.datetime import from_excel
from hardware_snapshot import normalized, project, day


SYNONYMS = {
    'cedula': ['CEDULA', 'C.I.', 'CI', 'IDENTIFICACION', 'NRO DE CEDULA', 'NUM DE CEDULA', 'NUMERO DE CEDULA', 'NUMERO DE IDENTIFICACION', 'NRO IDENTIFICACION', 'NRO DE IDENTIFICACION', 'NUM DE IDENTIFICACION', 'DOCUMENTO', 'DNI', 'PASAPORTE', 'OTRO DOCUMENTO', 'RUC'],
    'name': ['NOMBRES', 'NOMBRE', 'NOMBRE COMPLETO', 'APELLIDOS Y NOMBRES', 'NOMBRES Y APELLIDOS', 'EMPLEADO', 'COLABORADOR', 'TRABAJADOR'],
    'lastName': ['APELLIDOS', 'APELLIDO'],
    'position': ['CARGO', 'CARGOS', 'PUESTO', 'FUNCION', 'DENOMINACION DEL CARGO'],
    'startDate': ['F. INGRESO', 'FECHA INGRESO', 'FECHA DE INGRESO'],
    'endDate': ['F. SALIDA', 'FECHA SALIDA', 'FECHA DE SALIDA', 'FECHA BAJA', 'FECHA DE CESE', 'FECHA FIN'],
    'project': ['PROYECTO', 'OBRA'], 'area': ['AREA', 'DEPARTAMENTO', 'GERENCIA'],
    'costCenter': ['CCOS NOMBRE', 'CENTRO DE COSTO', 'CENTRO COSTO', 'CCOSTO'],
    'company': ['EMPRESA', 'RAZON SOCIAL', 'COMPANIA'], 'email': ['CORREO', 'EMAIL', 'E-MAIL', 'MAIL'],
}


def norm(value):
    return ' '.join(normalized(value).replace('.', '').split())


def short(value):
    if value is None:
        return ''
    if isinstance(value, (date, datetime)):
        return value.isoformat()[:10]
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()[:180]


def company_key(value):
    key = re.sub(r'[^a-z0-9]', '', norm(value).lower())
    if 'metrodequito' in key or key.startswith('cfmq'):
        return 'cfmq'
    for prefix in ('ripconciv', 'geoforce', 'urbanprojects', 'consorciopuentedaule', 'confluencia', 'ppccpp', 'obrasec'):
        if key.startswith(prefix):
            return prefix
    return key


def _read(content, filename):
    ext = Path(filename).suffix.lower()
    if ext == '.xls':
        raise ValueError('Guarda el archivo como .xlsx')
    if ext in ('.xlsx', '.xlsm'):
        try:
            book = load_workbook(BytesIO(content), read_only=True, data_only=True)
            try:
                return {sheet.title: list(sheet.iter_rows(values_only=True)) for sheet in book}, book.epoch
            finally:
                book.close()
        except Exception as exc:
            raise ValueError('No se pudo leer el libro de Excel') from exc
    if ext not in ('.csv', '.txt'):
        raise ValueError('Selecciona un archivo .xlsx, .xlsm o .csv')
    for encoding in ('utf-8-sig', 'cp1252', 'latin-1'):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    try:
        delimiter = csv.Sniffer().sniff(text[:16384], delimiters=';,\t|').delimiter
    except csv.Error:
        delimiter = max(';,\t|', key=lambda sep: text[:16384].count(sep))
    return {Path(filename).stem: list(csv.reader(StringIO(text), delimiter=delimiter))}, None


def mapping(row):
    candidates = []
    for col, value in enumerate(row):
        value = norm(value)
        if not value:
            continue
        for field, aliases in SYNONYMS.items():
            aliases = [norm(a) for a in aliases]
            score = 2 if value in aliases else 1 if any(len(a) > 3 and re.search(r'\b' + re.escape(a) + r'\b', value) for a in aliases) else 0
            if score:
                candidates.append((-score, col, field))
    result, used = {}, set()
    for _, col, field in sorted(candidates):
        if field not in result and col not in used:
            result[field] = col
            used.add(col)
    return result


def analyze(content, filename, header_rows=None):
    sheets, _ = _read(content, filename)
    result = []
    for name, rows in sheets.items():
        ranked = [(len(m), -i, m) for i, row in enumerate(rows[:40], 1) if (m := mapping(row)) and ('cedula' in m or 'name' in m)]
        score, negative, columns = max(ranked, default=(0, -1, {}), key=lambda item: item[:2])
        header = (header_rows or {}).get(name, -negative)
        if not isinstance(header, int) or not 1 <= header <= max(1, len(rows)):
            raise ValueError('Fila de encabezado inválida')
        if header != -negative:
            columns = mapping(rows[header - 1])
            score = len(columns)
        col = columns.get('cedula')
        last = max((i for i, row in enumerate(rows, 1) if i > header and col is not None and col < len(row) and short(row[col])), default=header)
        result.append({'name': name, 'totalRows': len(rows), 'totalColumns': max(map(len, rows), default=0),
                       'rows': [[short(v) for v in row] for row in rows[:40]], 'headerRow': header, 'score': score,
                       'columns': columns, 'firstRow': header + 1, 'lastRow': last})
    return {'sheets': result, 'bestSheet': max(result, key=lambda s: s['score'])['name'] if result else None}


def _document(value):
    value = short(value).upper()
    digits = re.sub(r'[\s.\-]', '', value)
    if digits.isdigit():
        if len(digits) == 9:
            digits = digits.zfill(10)
        return (digits, '') if len(digits) in (10, 13) else ('', '')
    if re.fullmatch(r'(?=.*[A-Z])(?=.*\d)[A-Z0-9]{5,20}', digits):
        return digits, 'otro documento'
    return '', ''


def parse_with_config(content, filename, config, default_company, today=None):
    sheets, epoch = _read(content, filename)
    today = today or date.today()
    stats = {'rowsRead': 0, 'validPeople': 0, 'invalidCedulas': [], 'duplicates': 0, 'withoutPosition': 0, 'withoutName': 0, 'pastExit': 0}
    people = {}
    selected = config.get('sheets') if isinstance(config, dict) else None
    if not isinstance(selected, list) or not selected:
        raise ValueError('Incluye al menos una hoja')
    for setting in selected:
        name, columns = setting.get('name'), setting.get('columns', {})
        if name not in sheets:
            raise ValueError('La hoja seleccionada no existe')
        if any(field not in columns for field in ('cedula', 'name')):
            raise ValueError('Asigna las columnas obligatorias: cédula y nombre')
        if any(field not in SYNONYMS or not isinstance(col, int) or isinstance(col, bool) or col < 0 for field, col in columns.items()) or len(set(columns.values())) != len(columns):
            raise ValueError('El mapeo de columnas es inválido o tiene columnas repetidas')
        rows = sheets[name]
        header, first, last = setting.get('headerRow'), setting.get('firstRow'), setting.get('lastRow') or len(rows)
        if not all(isinstance(v, int) for v in (header, first, last)) or not 1 <= header < first <= last <= len(rows):
            raise ValueError('Revisa las filas de encabezado, inicio y fin')
        if any(col >= max(map(len, rows), default=0) for col in columns.values()):
            raise ValueError('La columna seleccionada no existe')
        header_values = {field: norm(rows[header - 1][col]) if col < len(rows[header - 1]) else '' for field, col in columns.items()}
        for number in range(first, last + 1):
            row = rows[number - 1]
            data = {field: row[col] if col < len(row) else None for field, col in columns.items()}
            repeated = all(header_values[field] and norm(data.get(field)) == header_values[field] for field in ('cedula', 'name'))
            if not any(short(v) for v in row) or repeated or norm(data.get('cedula')) in [norm(a) for a in SYNONYMS['cedula']] or any(re.match(r'^(SUB\s*TOTAL(?:ES)?|TOTAL(?:ES)?)(\s|:|$)', norm(v)) for v in row):
                continue
            stats['rowsRead'] += 1
            key, document_type = _document(data.get('cedula'))
            if not key:
                stats['invalidCedulas'].append({'sheet': name, 'row': number, 'value': short(data.get('cedula'))})
                continue
            full_name = ' '.join(short(data.get(f)) for f in ('lastName', 'name') if short(data.get(f)))
            if not short(data.get('name')):
                stats['withoutName'] += 1  # una fila sin nombre no tumba toda la carga: se informa y se omite
                continue
            end = data.get('endDate')
            if isinstance(end, (int, float)):
                try:
                    end = from_excel(end, epoch) if epoch else from_excel(end)
                except (ValueError, OverflowError):
                    end = None
            end = day(end)
            if end and end < today:
                stats['pastExit'] += 1
                continue
            if key in people:
                stats['duplicates'] += 1
            person = {'cedula': key, 'name': full_name, 'position': short(data.get('position')), 'area': normalized(data.get('area')),
                      'project': project(data.get('project')), 'company': short(data.get('company')) or default_company}
            if document_type:
                person['documentType'] = document_type
            people[key] = person
    stats['validPeople'] = len(people)
    stats['withoutPosition'] = sum(not p['position'] for p in people.values())
    return {'people': list(people.values()), 'stats': stats}


def merge_payrolls(loads):
    """Las cargas válidas por empresa sustituyen su segmento general; luego gana la fecha."""
    replaced = {company_key(load['company']) for load in loads if load.get('company') and not load.get('error')}
    people, files = {}, []
    for load in sorted(loads, key=lambda item: item.get('uploadedAt') or ''):
        files.append({k: load.get(k) for k in ('company', 'filename', 'uploadedAt', 'error')} | {'people': len(load.get('people', []))})
        for person in load.get('people', []):
            if not load.get('company') and any(company_key(person.get('company')).startswith(key) for key in replaced):
                continue
            people[person['cedula']] = person
    return {'people': list(people.values()), 'files': files, 'generatedAt': max((x.get('uploadedAt') or '' for x in loads), default='')}
