"""Acceso a Hardware por empresa o proyecto (consorcios, obras): reglas por correo o dominio y recorte de la foto.
No depende de Azure: function_app carga y guarda el archivo, aquí solo se valida y se filtra."""
import re
import unicodedata

# Pestañas que un acceso por empresa puede ver. «Cierre mensual» no: es de todo RIPCON y lo arma TI para Auditoría.
TABS = ['resumen', 'estado', 'compras', 'bajas', 'seguros', 'personas', 'licencias', 'proyectos', 'calidad', 'explorar']
DEFAULT_TABS = ['resumen', 'estado', 'compras', 'bajas', 'proyectos']
# Igual que frontend/src/pages/hardware/companies.mjs: consorcios sin RUC en RIP_TIC y razones sociales antiguas.
CONSORTIA = ['CFMQ', 'CONFLUENCIA', 'PPCCPP', 'OBRAS-EC']
LEGACY_COMPANIES = {
    'ripconcivcialtda': '1791344154001', 'geoforcesa': '0992480440001',
    'consorciopuentedauleguayaquilii': '0993122882001',
    'urbanprojectssa': '1792615593001',
}
EMAIL = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
DOMAIN = re.compile(r'^@[a-z0-9-]+(\.[a-z0-9-]+)+$')
KEEP = ('generatedAt', 'sources', 'payrollUploaded', 'hasAreas', 'areaSource', 'purchasesBySupplier')


def canonical(value):
    text = unicodedata.normalize('NFD', str(value or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]', '', text)


def _company_key(value):
    value = value if isinstance(value, str) else ''
    if len(value) == 13 and value.isascii() and value.isdigit():
        return value
    if value.startswith('consorcio:') and 1 <= len(value) - 10 <= 60:
        return value
    raise ValueError('Empresa inválida en el acceso: usa un RUC de 13 dígitos o un consorcio')


def validate_access(data):
    data = data if isinstance(data, dict) else {}
    rules_in = data.get('rules', [])
    if not isinstance(rules_in, list) or len(rules_in) > 500:
        raise ValueError('Accesos: usa una lista de hasta 500 reglas')
    rules, seen = [], set()
    for rule in rules_in:
        if not isinstance(rule, dict):
            raise ValueError('Regla de acceso inválida')
        match = str(rule.get('match') or '').strip().lower()
        if not (EMAIL.match(match) or DOMAIN.match(match)):
            raise ValueError(f'«{match or "vacío"}» no es un correo ni un dominio (@empresa.com)')
        if match in seen:
            raise ValueError(f'La regla {match} está repetida')
        seen.add(match)
        companies, projects = rule.get('companies', []), rule.get('projects', [])
        if not isinstance(companies, list) or not isinstance(projects, list) or len(companies) > 50 or len(projects) > 200:
            raise ValueError('Empresas o proyectos inválidos en el acceso')
        companies = list(dict.fromkeys(_company_key(c) for c in companies))
        projects = list(dict.fromkeys(str(p).strip() for p in projects if str(p).strip()))
        if any(len(p) > 20 for p in projects):
            raise ValueError('Código de proyecto inválido')
        if not companies and not projects:
            raise ValueError(f'La regla {match} necesita al menos una empresa o un proyecto')
        label = str(rule.get('label') or '').strip()[:80]
        rules.append({'match': match, 'label': label, 'companies': companies, 'projects': projects})
    tabs = data.get('tabs', DEFAULT_TABS)
    if not isinstance(tabs, list) or not tabs or any(t not in TABS for t in tabs):
        raise ValueError('Pestañas inválidas para los accesos por empresa')
    return {'rules': rules, 'tabs': [t for t in TABS if t in tabs]}


def rule_for(email, access):
    """Regla del correo exacto; si no hay, la del dominio."""
    email = str(email or '').strip().lower()
    if not email or not access:
        return None
    rules = access.get('rules') or []
    exact = next((r for r in rules if r.get('match') == email), None)
    if exact:
        return exact
    domain = '@' + email.rsplit('@', 1)[-1]
    return next((r for r in rules if r.get('match') == domain), None)


def scope_for(email, access):
    rule = rule_for(email, access)
    if not rule:
        return None
    return {'match': rule['match'], 'label': rule.get('label', ''), 'companies': rule['companies'],
            'projects': rule['projects'], 'tabs': (access or {}).get('tabs') or DEFAULT_TABS}


def _groups(settings):
    groups = [(g['ruc'], g['shortName']) for g in (settings or {}).get('groupCompanies') or []]
    names = {canonical(name) for _, name in groups}
    return groups + [(f'consorcio:{c}', c) for c in CONSORTIA if canonical(c) not in names]


def _names(value):
    if isinstance(value, str):
        return [v.strip() for v in value.split(';') if v.strip()]
    return [v.get('name', '') if isinstance(v, dict) else str(v) for v in (value or [])]


def item_companies(item, groups, invoices):
    """Empresas del equipo, con la misma prioridad que el tablero: RIP_TIC, factura configurada, deducida."""
    if item.get('companySource') != 'RIP_TIC':
        assigned = invoices.get(str(item.get('invoice') or '').strip().casefold())
        if assigned:
            return {assigned}
    result = set()
    rucs = {g for g, _ in groups}
    for ruc in _names(item.get('companyRucs')):
        if ruc in rucs:
            result.add(ruc)
    for name in _names(item.get('companies')):
        key = canonical(name)
        legacy = LEGACY_COMPANIES.get(key)
        match = next((g for g, short in groups if (legacy and g == legacy) or (canonical(short) and key.startswith(canonical(short)))), None)
        if match:
            result.add(match)
    return result


def item_projects(item):
    codes = {str(item.get('lastProjectCode') or '').strip()}
    rip = str(item.get('ripProject') or '').strip()
    if rip:
        codes.add(rip.split(' ', 1)[0])
    return {c for c in codes if c}


def scope_snapshot(snapshot, scope, settings):
    """Foto recortada a las empresas o proyectos del acceso. Fuera: licencias, cuentas y centros de costo de todo RIPCON."""
    snapshot = snapshot or {}
    groups = _groups(settings)
    invoices = {str(r.get('invoice') or '').strip().casefold(): r.get('ruc')
                for r in (settings or {}).get('invoiceCompanies') or [] if r.get('invoice')}
    companies, projects = set(scope.get('companies') or []), set(scope.get('projects') or [])
    items = [i for i in snapshot.get('items') or []
             if item_companies(i, groups, invoices) & companies or item_projects(i) & projects]
    ids = {str(i.get('id')) for i in items}
    holders = {str(i.get('cedula')) for i in items if i.get('cedula')}
    company_names = {canonical(short) for g, short in groups if g in companies}
    people = [p for p in (snapshot.get('coverage') or {}).get('people') or []
              if str(p.get('cedula')) in holders or (company_names and any(
                  canonical(c).startswith(n) for c in _names(p.get('companies') or p.get('company')) for n in company_names))]
    quality = snapshot.get('quality') or {}
    result = {key: snapshot[key] for key in KEEP if key in snapshot}
    result.update({
        'items': items,
        'disposals': [d for d in snapshot.get('disposals') or [] if str(d.get('itemId')) in ids],
        'disposalRequests': [r for r in snapshot.get('disposalRequests') or [] if str(r.get('itemId')) in ids],
        'coverage': {'people': people, 'byArea': []},
        'quality': {key: [v for v in quality.get(key) or [] if str(v.get('id') if isinstance(v, dict) else v) in ids]
                    for key in ('recoverEquipment', 'withoutPurchaseDate', 'unassignedComputers', 'toActivate')},
        'licenses': {}, 'costCenters': {}, 'deliveries': [],
        'scope': {'companies': sorted(companies), 'projects': sorted(projects)},
    })
    result['quality']['unmatchedProjects'] = []
    return result
