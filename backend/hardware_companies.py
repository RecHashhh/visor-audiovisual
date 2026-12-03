"""Reglas de empresa compartidas por cálculo, lectura y recorte de Hardware."""
import re
import unicodedata

DEFAULT_CONSORTIA = [
    {'shortName': name, 'keywords': words, 'requiresConsorcio': required, 'ruc': target}
    for name, words, required, target in [
        ('CONFLUENCIA', ['CONFLUENCIA'], False, 'consorcio:CONFLUENCIA'),
        ('PPCCPP', ['PPCCPP'], False, 'consorcio:PPCCPP'),
        ('OBRAS-EC', ['OBRAS EC', 'OBRASEC'], False, 'consorcio:OBRAS-EC'),
        ('CFMQ', ['METRO DE QUITO'], True, 'consorcio:CFMQ'),
        ('PUENTE DAULE', ['PUENTE DAULE'], False, '0993122882001'),
    ]
]
DEFAULT_COMPANY_ALIASES = [
    {'text': name, 'ruc': ruc} for name, ruc in [
        ('RIPCONCIV CIA. LTDA', '1791344154001'), ('GEOFORCE S.A.', '0992480440001'),
        ('CONSORCIO PUENTE DAULE - GUAYAQUIL II', '0993122882001'),
        ('URBAN PROJECTS S.A.', '1792615593001'),
    ]
]
CORRECTION_SOURCE = 'Corrección (configuración)'


def canonical(value):
    value = unicodedata.normalize('NFKD', str(value or '')).encode('ascii', 'ignore').decode().upper()
    return ' '.join(re.findall(r'[A-Z0-9]+', value))


def alias_key(value):
    return canonical(value).replace(' ', '')


def match_consortium(project, rules=None):
    words = canonical(project)
    return next((r for r in (DEFAULT_CONSORTIA if rules is None else rules)
                 if (not r['requiresConsorcio'] or 'CONSORCIO' in words.split()) and
                 any(canonical(k) in words for k in r['keywords'])), None)


def company_groups(settings):
    from hardware_preferences import DEFAULT_GROUP_COMPANIES
    groups = list(settings.get('groupCompanies', DEFAULT_GROUP_COMPANIES))
    for row in settings.get('consortia', DEFAULT_CONSORTIA):
        if row['ruc'].startswith('consorcio:') and not any(g['ruc'] == row['ruc'] for g in groups):
            groups.append({'ruc': row['ruc'], 'shortName': row['shortName']})
    return groups


def records(value):
    if isinstance(value, str):
        value = [v.strip() for v in value.split(';') if v.strip()]
    return [{'name': v, 'ruc': ''} if isinstance(v, str) else dict(v) for v in (value or []) if isinstance(v, (str, dict))]


def equipment_keys(item):
    return {canonical(item.get(k)) for k in ('code', 'serial') if item.get(k)}


def apply_company_settings(snapshot, settings):
    """No muta la foto persistida. Las fuentes originales permiten quitar una corrección sin actualizar."""
    snapshot, settings = snapshot or {}, settings or {}
    if 'items' not in snapshot:
        return dict(snapshot)
    groups = {g['ruc']: g['shortName'] for g in company_groups(settings)}
    aliases = {alias_key(r['text']): r['ruc'] for r in settings.get('companyAliases', DEFAULT_COMPANY_ALIASES)}
    overrides = {canonical(code): row for row in settings.get('equipmentCompanies', []) for code in row['codes']}
    people = {str(p.get('cedula')): p for p in (snapshot.get('coverage') or {}).get('people') or []}

    def target(ruc):
        return {'name': groups.get(ruc, ruc.removeprefix('consorcio:')), 'ruc': ruc}

    def resolve(values):
        result, changed = [], False
        for record in records(values):
            key = alias_key(record.get('name'))
            if key in aliases:
                changed = True
                if aliases[key]:
                    result.append(target(aliases[key]))
            elif key != 'SINEMPRESA':
                result.append(record)
        return result, changed

    items = []
    for raw in snapshot.get('items') or []:
        item = dict(raw)
        original = item.get('companyInputs')
        source = item.get('companySource', '')
        if original is None:
            holder = people.get(str(item.get('cedula') or item.get('lastCedula')), {})
            rip = records(item.get('companyRecords') or item.get('companies'))
            rucs = item.get('companyRucs') or []
            rucs = [rucs] if isinstance(rucs, str) else rucs
            for index, record in enumerate(rip):
                record['ruc'] = record.get('ruc') or (rucs[index] if index < len(rucs) else item.get('companyRuc', ''))
            original = {'rip': rip if source in ('RIP_TIC', '') else [],
                        'payroll': item.get('companies') if source == 'Custodio (nómina)' else holder.get('companies') or holder.get('company') or [],
                        'project': item.get('ripProject') or ' '.join(str(item.get(k) or '') for k in ('lastProjectCode', 'lastProjectName'))}
        rip_records = records(original.get('rip'))
        rucs = original.get('ripRucs') or []
        rucs = [v.strip() for v in rucs.split(';')] if isinstance(rucs, str) else rucs
        for index, record in enumerate(rip_records):
            record['ruc'] = record.get('ruc') or (rucs[index] if index < len(rucs) else original.get('ripRuc', ''))
        companies, changed = resolve(rip_records)
        invoice_eligible = not companies
        source = CORRECTION_SOURCE if changed and companies else ('RIP_TIC' if companies else '')
        rule = match_consortium(original.get('project'), settings.get('consortia', DEFAULT_CONSORTIA))
        if not companies and rule:
            companies, source = [target(rule['ruc'])], 'Consorcio (proyecto)'
        # Fotos anteriores no siempre guardaban el proyecto; conservar la deducción disponible.
        if not companies and not original.get('project') and raw.get('companySource') == 'Consorcio (proyecto)':
            companies, changed = resolve(raw.get('companies'))
            source = CORRECTION_SOURCE if changed else 'Consorcio (proyecto)'
        if not companies:
            companies, changed = resolve(original.get('payroll'))
            source = CORRECTION_SOURCE if changed and companies else ('Custodio (nómina)' if companies else '')
        override = next((overrides[k] for k in sorted(equipment_keys(item)) if k in overrides), None)
        if override:
            companies, source = [target(override['ruc'])], CORRECTION_SOURCE
            invoice_eligible = False
        item.update(companyInputs=original, companies=companies, companyRecords=companies, companyRucs=[r.get('ruc', '') for r in companies],
                    companyRuc='', companySource=source, companyInvoiceEligible=invoice_eligible)
        items.append(item)
    return {**snapshot, 'items': items}
