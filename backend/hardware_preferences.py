"""Validación de preferencias del tablero; no depende de Azure."""

from hardware_v3 import LICENSE_PRICES
import math
from hardware_companies import DEFAULT_CONSORTIA, DEFAULT_COMPANY_ALIASES, canonical, alias_key

DEFAULT_EXCLUDED_POSITIONS = [
    'CHOFER', 'LIMPIEZA', 'SERVICIOS GENERALES', 'CONSERJE', 'GUARDIA', 'MENSAJERO',
]

DEFAULT_GROUP_COMPANIES = [
    {'ruc': '1791344154001', 'shortName': 'RIPCONCIV'},
    {'ruc': '0992480440001', 'shortName': 'GEOFORCE'},
    {'ruc': '0993122882001', 'shortName': 'Consorcio Puente Daule'},
    {'ruc': '1792615593001', 'shortName': 'Urban Projects'},
]


def validate_group_companies(companies):
    if not isinstance(companies, list) or len(companies) > 100:
        raise ValueError('Empresas del grupo: usa una lista de hasta 100 empresas')
    result, seen = [], set()
    for company in companies:
        if not isinstance(company, dict):
            raise ValueError('Empresa del grupo inválida')
        ruc, name = company.get('ruc'), company.get('shortName')
        if not isinstance(ruc, str) or len(ruc) != 13 or not ruc.isascii() or not ruc.isdigit():
            raise ValueError('El RUC debe contener exactamente 13 dígitos')
        if ruc in seen:
            raise ValueError('No se permite repetir el RUC de una empresa')
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
            raise ValueError('El nombre corto debe tener entre 1 y 80 caracteres')
        if name.strip().casefold() in {row['shortName'].casefold() for row in result}:
            raise ValueError('No se permite repetir el nombre corto de una empresa')
        seen.add(ruc)
        result.append({'ruc': ruc, 'shortName': name.strip()})
    return result


def validate_invoice_companies(rows):
    """Empresa compradora por factura, para equipos sin empresa en RIP_TIC (la factura de RIP_TIC no guarda el comprador).
    ruc: el de una empresa del grupo (13 dígitos) o «consorcio:NOMBRE»."""
    if not isinstance(rows, list) or len(rows) > 2000:
        raise ValueError('Empresa por factura: usa una lista de hasta 2000 facturas')
    result, seen = [], set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError('Empresa por factura inválida')
        invoice, ruc = row.get('invoice'), row.get('ruc')
        if not isinstance(invoice, str) or not 1 <= len(invoice.strip()) <= 60:
            raise ValueError('El número de factura debe tener entre 1 y 60 caracteres')
        valid_ruc = isinstance(ruc, str) and ((len(ruc) == 13 and ruc.isascii() and ruc.isdigit()) or
                                             (ruc.startswith('consorcio:') and 1 <= len(ruc) - 10 <= 60))
        if not valid_ruc:
            raise ValueError('La empresa de la factura debe ser un RUC de 13 dígitos o un consorcio')
        key = invoice.strip().casefold()
        if key in seen:
            raise ValueError('No se permite repetir una factura')
        seen.add(key)
        result.append({'invoice': invoice.strip(), 'ruc': ruc})
    return result


DEFAULT_EQUIPMENT_TYPES = ['LAPTOP', 'CPU', 'MONITOR', 'CELULAR']


def validate_equipment_types(types):
    """Tipos de RIP_TIC que entran al tablero (MOVIL ya se cuenta como CELULAR)."""
    if not isinstance(types, list) or not 1 <= len(types) <= 60:
        raise ValueError('Tipos de equipo: elige entre 1 y 60 tipos')
    if any(not isinstance(t, str) or not 1 <= len(t.strip()) <= 60 for t in types):
        raise ValueError('Tipo de equipo inválido')
    return list(dict.fromkeys(t.strip().upper() for t in types))


DIMENSIONS = {
    'equipment': {'year', 'month', 'type', 'brand', 'company', 'supplier', 'project', 'area'},
    'value': {'year', 'month', 'type', 'brand', 'company', 'supplier', 'project', 'area'},
    'disposals': {'year', 'month', 'type', 'brand', 'company', 'supplier', 'project', 'area', 'reason'},
    'requests': {'year', 'month', 'type', 'brand', 'company', 'supplier', 'project', 'area', 'reason', 'category'},
    'people': {'project', 'area', 'status', 'position', 'license'},
    'licenses': {'license'},
}


def validate_settings(data):
    values = data.get('excludedPositions') if isinstance(data, dict) else None
    if not isinstance(values, list) or len(values) > 100:
        raise ValueError('Cargos excluidos: usa una lista de hasta 100 textos')
    if any(not isinstance(v, str) or not v.strip() or len(v) > 120 for v in values):
        raise ValueError('Cada cargo debe tener entre 1 y 120 caracteres')
    prices = data.get('licensePrices', {})
    if not isinstance(prices, dict) or len(prices) > 300 or any(
        not isinstance(k, str) or not 1 <= len(k) <= 160 or isinstance(v, bool) or
        not isinstance(v, (int, float)) or not math.isfinite(v) or not 0 <= v <= 100000
        for k, v in prices.items()
    ):
        raise ValueError('Precios de licencia inválidos: usa importes USD no negativos')
    group_companies = validate_group_companies(data.get('groupCompanies', DEFAULT_GROUP_COMPANIES))
    company_rules = validate_company_rules(data, group_companies)
    features = data.get('features', {})
    if not isinstance(features, dict) or type(features.get('personalCards', False)) is not bool:
        raise ValueError('Funciones opcionales: Mis tarjetas debe ser una casilla')
    return {'excludedPositions': list(dict.fromkeys(v.strip() for v in values)),
            'features': {'personalCards': features.get('personalCards', False)},
            'licensePrices': {**LICENSE_PRICES, **prices},
            'groupCompanies': group_companies,
            **company_rules,
            'invoiceCompanies': validate_invoice_companies(data.get('invoiceCompanies', [])),
            'equipmentTypes': validate_equipment_types(data.get('equipmentTypes', DEFAULT_EQUIPMENT_TYPES))}


def validate_company_rules(data, groups):
    def rows(key, default, maximum):
        value = data.get(key, default)
        if not isinstance(value, list) or len(value) > maximum or any(not isinstance(r, dict) for r in value):
            raise ValueError(f'{key}: lista inválida (máximo {maximum})')
        return value

    def string(value, label, maximum=120):
        if not isinstance(value, str) or not 1 <= len(value.strip()) <= maximum:
            raise ValueError(f'{label}: escribe entre 1 y {maximum} caracteres')
        return value.strip()

    consortia, names = [], set()
    for row in rows('consortia', DEFAULT_CONSORTIA, 100):
        name = string(row.get('shortName'), 'Nombre del consorcio', 60)
        if not canonical(name) or canonical(name) in names:
            raise ValueError('Consorcio repetido')
        names.add(canonical(name))
        words = row.get('keywords')
        if not isinstance(words, list) or not 1 <= len(words) <= 30:
            raise ValueError('Cada consorcio necesita entre 1 y 30 palabras de reconocimiento')
        words = list(dict.fromkeys(string(w, 'Palabras del consorcio') for w in words))
        if any(not canonical(word) for word in words):
            raise ValueError('Las palabras del consorcio deben contener letras o números')
        if type(row.get('requiresConsorcio')) is not bool:
            raise ValueError('Exige Consorcio debe ser una casilla')
        ruc = row.get('ruc')
        if not isinstance(ruc, str):
            raise ValueError('Destino inválido en el consorcio')
        if ruc != f'consorcio:{name}' and ruc not in {g['ruc'] for g in groups}:
            # Los valores de respaldo se conservan aunque se haya quitado una empresa del grupo.
            if row not in DEFAULT_CONSORTIA:
                raise ValueError('Destino del consorcio: elige una empresa del grupo o el propio consorcio')
        consortia.append({'shortName': name, 'keywords': words, 'requiresConsorcio': row['requiresConsorcio'], 'ruc': ruc})
    targets = {g['ruc'] for g in groups} | {r['ruc'] for r in consortia}
    aliases, seen = [], set()
    for row in rows('companyAliases', DEFAULT_COMPANY_ALIASES, 2000):
        name = string(row.get('text'), 'Texto de empresa')
        key, ruc = alias_key(name), row.get('ruc')
        if not key or key in seen or not isinstance(ruc, str) or (ruc and ruc not in targets and row not in DEFAULT_COMPANY_ALIASES):
            raise ValueError('Equivalencia repetida o destino inválido')
        seen.add(key)
        aliases.append({'text': name, 'ruc': ruc})
    equipment, seen = [], set()
    for row in rows('equipmentCompanies', [], 2000):
        codes = row.get('codes')
        if not isinstance(codes, list) or not 1 <= len(codes) <= 5000:
            raise ValueError('Corrección por equipo: usa entre 1 y 5000 códigos o series')
        codes = [string(c, 'Código o serie', 100) for c in codes]
        keys = [canonical(c) for c in codes]
        if any(not k or k in seen for k in keys) or len(set(keys)) != len(keys):
            raise ValueError('Código o serie repetido')
        seen.update(keys)
        if not isinstance(row.get('ruc'), str) or row['ruc'] not in targets:
            raise ValueError('Empresa inválida en la corrección por equipo')
        equipment.append({'codes': codes, 'ruc': row['ruc'], 'reason': string(row.get('reason'), 'Motivo', 160)})
    return {'consortia': consortia, 'companyAliases': aliases, 'equipmentCompanies': equipment}


def validate_views(data):
    views = data.get('views') if isinstance(data, dict) else None
    if not isinstance(views, list) or len(views) > 24:
        raise ValueError('Se permiten hasta 24 tarjetas personales')
    result, ids = [], set()
    for view in views:
        if not isinstance(view, dict):
            raise ValueError('Tarjeta inválida')
        identity, name = view.get('id'), view.get('name')
        if not isinstance(identity, str) or not 1 <= len(identity) <= 80 or identity in ids:
            raise ValueError('Cada tarjeta debe tener un identificador único')
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 120:
            raise ValueError('El nombre debe tener entre 1 y 120 caracteres')
        measure = view.get('measure')
        dimension, split = view.get('dimension'), view.get('split', '')
        if not isinstance(measure, str) or not isinstance(dimension, str) or \
                measure not in DIMENSIONS or dimension not in DIMENSIONS[measure]:
            raise ValueError('Medida o dimensión inválida')
        if not isinstance(split, str):
            raise ValueError('La segunda dimensión debe ser texto')
        if split and (split not in DIMENSIONS[measure] or split == dimension):
            raise ValueError('La segunda dimensión debe ser válida y distinta')
        if view.get('kind') not in ('bars', 'horizontal', 'stacked', 'grouped', 'line', 'table'):
            raise ValueError('Tipo de gráfico inválido')
        if type(view.get('top')) is not int or view['top'] not in (0, 5, 10, 20):
            raise ValueError('Top N inválido')
        ids.add(identity)
        result.append({
            'id': identity, 'name': name.strip(), 'measure': measure,
            'dimension': dimension, 'split': split, 'kind': view['kind'], 'top': view['top'],
        })
    return {'views': result}
