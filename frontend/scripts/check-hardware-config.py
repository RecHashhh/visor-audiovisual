"""Regresión de Configuración con datos sintéticos y todas las APIs interceptadas.

Requiere Playwright de Python y Vite en localhost:5175 (o HWC_BASE).
Ejecutar: python scripts/check-hardware-config.py
"""
import copy
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('HWC_BASE', 'http://127.0.0.1:5175')
OUT = Path(__file__).resolve().parent.parent / '.shots' / 'hardware-config'
COMPANY = {'ruc': '1234567890001', 'shortName': 'Empresa Demo'}
SETTINGS = {'groupCompanies': [COMPANY], 'invoiceCompanies': [], 'equipmentTypes': ['LAPTOP'],
            'excludedPositions': [], 'licensePrices': {'SKU_A': 10}}
ACCESS = {'rules': [{'match': '@demo.example', 'label': 'Demo', 'companies': [COMPANY['ruc']], 'projects': []}],
          'tabs': ['resumen']}
SNAPSHOT = {'generatedAt': '2026-11-30T10:00:00Z', 'items': [
    {'id': 'demo-1', 'type': 'LAPTOP', 'invoice': 'DEMO-001', 'purchaseDate': '2026-10-01',
     'value': 100, 'companies': [], 'active': True, 'ripProject': '100 Proyecto demo'}],
    'coverage': {'people': [{'cedula': 'demo', 'position': 'Analista'}]},
    'licenses': {'bySku': [
        {'sku': 'SKU_A', 'license': 'Licencia A', 'assigned': 2, 'purchased': 3},
        {'sku': 'SKU_B', 'license': 'Licencia B', 'assigned': 1, 'purchased': 2}]}}


def run(browser, mode='ok'):
    context = browser.new_context(viewport={'width': 1366, 'height': 900})
    context.add_init_script("localStorage.setItem('ripcon-dev-preview', '1')")
    page = context.new_page()
    errors, writes = [], []
    settings = copy.deepcopy(SETTINGS)
    access = copy.deepcopy(ACCESS)
    page.on('pageerror', lambda error: errors.append(str(error)))

    def api(route):
        nonlocal settings, access
        path = route.request.url.split('/api/', 1)[1].split('?')[0]
        if route.request.method != 'GET':
            body = route.request.post_data_json
            writes.append((path, body))
            if mode == 'save-error':
                route.fulfill(status=500, json={'error': 'Fallo simulado al guardar'})
                return
            if path == 'hardware/settings':
                settings.update(body)
                settings['groupCompanies'] = [{**row, 'shortName': row['shortName'].strip()} for row in settings['groupCompanies']]
                route.fulfill(json=settings)
                return
            if path == 'hardware/access':
                access = body
                route.fulfill(json=access)
                return
            raise AssertionError(f'Escritura inesperada: {path}')
        failed = {'access-error': 'hardware/access', 'settings-error': 'hardware/settings',
                  'views-error': 'hardware/views', 'photo-error': 'hardware'}.get(mode)
        if path == failed:
            route.fulfill(status=500, json={'error': 'Fallo simulado de carga'})
            return
        responses = {
            'me': {'allowed': True, 'isAdmin': True, 'caps': {'hardware': True, 'hardwareAdmin': True},
                   'sections': '*', 'groups': []},
            'hardware': SNAPSHOT, 'hardware/settings': settings,
            'hardware/views': {'views': []}, 'hardware/access': access,
        }
        route.fulfill(json=responses.get(path, {}))

    context.route('**/api/**', api)
    page.goto(f'{BASE}/hardware?config')
    return context, page, errors, writes


def section(page, label):
    page.get_by_role('navigation', name='Secciones de configuración').get_by_role('button', name=label).click()


def clean(page):
    expect(page.get_by_text('Todo guardado', exact=True)).to_be_visible()
    expect(page.get_by_role('button', name='Guardar cambios', exact=True)).to_be_disabled()


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    OUT.mkdir(parents=True, exist_ok=True)
    context, page, errors, writes = run(browser)
    expect(page.get_by_role('heading', name='Accesos por empresa o proyecto')).to_be_visible()
    section(page, 'Empresa por factura')
    select = page.get_by_role('combobox', name='Empresa de la factura DEMO-001', exact=True)
    select.select_option(COMPANY['ruc'])
    select.select_option('')
    page.get_by_role('button', name='Guardar cambios', exact=True).click()
    clean(page)
    section(page, 'Precios de licencias')
    price = page.get_by_role('spinbutton', name='Precio de SKU_A', exact=True)
    price.fill('10.00')
    page.get_by_role('button', name='Guardar cambios', exact=True).click()
    clean(page)
    price.fill('100001')
    expect(price).to_have_attribute('aria-invalid', 'true')
    expect(page.get_by_role('button', name='Guardar cambios', exact=True)).to_be_disabled()
    page.get_by_role('button', name='Descartar', exact=True).click()
    page.get_by_role('checkbox', name='Solo sin precio').check()
    missing = page.get_by_role('spinbutton', name='Precio de SKU_B', exact=True)
    missing.fill('20')
    expect(missing).to_be_visible()
    page.get_by_role('button', name='Descartar', exact=True).click()
    page.get_by_role('checkbox', name='Solo sin precio').uncheck()
    before = page.locator('.hwc-table tbody tr').all_text_contents()
    price.fill('0')
    after = page.locator('.hwc-table tbody tr').all_text_contents()
    assert [('SKU_A' in s, 'SKU_B' in s) for s in before] == [('SKU_A' in s, 'SKU_B' in s) for s in after]
    page.get_by_role('button', name='Descartar', exact=True).click()
    section(page, 'Empresas del grupo')
    name = page.get_by_role('textbox', name='Nombre corto de empresa 1', exact=True)
    name.fill('Empresa Demo  ')
    page.get_by_role('button', name='Guardar cambios', exact=True).click()
    clean(page)
    ruc = page.get_by_role('textbox', name='RUC de empresa 1', exact=True)
    ruc.fill('123')
    expect(ruc).to_have_attribute('aria-invalid', 'true')
    expect(name).not_to_have_attribute('aria-invalid', 'true')
    page.get_by_role('button', name='Descartar', exact=True).click()
    section(page, 'Accesos por empresa')
    page.get_by_role('combobox', name='Empresas de la regla 1', exact=True).click()
    page.get_by_role('searchbox', name='Buscar en Empresas de la regla 1').fill('consulta temporal')
    page.get_by_role('button', name='Agregar regla', exact=True).click()
    expect(page.get_by_role('combobox', name='Empresas de la regla 1', exact=True)).to_contain_text('Ninguna empresa')
    expect(page.get_by_role('combobox', name='Empresas de la regla 2', exact=True)).to_contain_text('1 seleccionados')
    page.get_by_role('button', name='Descartar', exact=True).click()
    section(page, 'Empresas del grupo')
    name.fill('Empresa editada')
    dialogs = []

    def dismiss(dialog):
        dialogs.append(dialog.message)
        dialog.dismiss()

    page.on('dialog', dismiss)
    for link in [page.get_by_role('link', name='Volver al tablero'), page.get_by_role('link', name='Módulos')]:
        link.click()
        expect(name).to_have_value('Empresa editada')
        assert 'config' in page.url
        assert page.locator('#service-transition').count() == 0
    section(page, 'Tipos de equipo')
    expect(name).to_have_value('Empresa editada')
    assert len(dialogs) == 3
    page.remove_listener('dialog', dismiss)
    page.get_by_role('button', name='Descartar', exact=True).click()

    for width in [1366, 1024, 390]:
        page.set_viewport_size({'width': width, 'height': 900})
        for label in ['Accesos por empresa', 'Empresa por factura', 'Empresas del grupo', 'Tipos de equipo', 'Cargos excluidos', 'Precios de licencias']:
            section(page, label)
            page.screenshot(path=str(OUT / f'{width}-{label.split()[0]}.png'))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), (width, label,
                page.evaluate("""[...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed').slice(0, 12).map(el => [el.tagName, el.className, Math.round(el.getBoundingClientRect().width)])"""))
    assert not errors, errors
    assert all('_key' not in json.dumps(body) for _, body in writes)
    context.close()
    print('PASS: guardados, validación, filtros estables, identidad de filas, navegación y 18 vistas adaptables')

    context, page, errors, writes = run(browser)
    page.get_by_role('link', name='Volver al tablero').click()
    page.get_by_role('link', name='Configuración', exact=True).click()
    section(page, 'Empresas del grupo')
    name = page.get_by_role('textbox', name='Nombre corto de empresa 1', exact=True)
    name.fill('No descartar')
    with page.expect_event('dialog') as pending:
        page.evaluate('history.back()')
    pending.value.dismiss()
    expect(name).to_have_value('No descartar')
    assert 'config' in page.url
    page.get_by_role('button', name='Descartar', exact=True).click()
    page.get_by_role('link', name='Volver al tablero').click()
    expect(page.get_by_role('tablist', name='Secciones de Hardware')).to_be_visible()
    assert not errors, errors
    context.close()
    print('PASS: cancelar Atrás y salir después de descartar')

    for mode in ['access-error', 'settings-error', 'views-error', 'photo-error', 'save-error']:
        context, page, errors, writes = run(browser, mode)
        if mode == 'access-error':
            expect(page.get_by_role('alert').filter(has_text='Recarga para reintentar')).to_be_visible()
            assert page.get_by_role('button', name='Agregar regla', exact=True).count() == 0
        elif mode in ('settings-error', 'photo-error'):
            expect(page.locator('.hwc-main [role="alert"]')).to_contain_text('Fallo simulado')
            assert page.locator('.hwc-main [aria-busy="true"]').count() == 0
        else:
            section(page, 'Precios de licencias')
            expect(page.get_by_role('heading', name='Precios de licencias', exact=True)).to_be_visible()
            if mode == 'save-error':
                page.get_by_role('spinbutton', name='Precio de SKU_A', exact=True).fill('15')
                page.get_by_role('button', name='Guardar cambios', exact=True).click()
                expect(page.get_by_role('alert')).to_contain_text('Fallo simulado al guardar')
                expect(page.get_by_role('spinbutton', name='Precio de SKU_A', exact=True)).to_have_value('15')
                expect(page.get_by_role('button', name='Guardar cambios', exact=True)).to_be_enabled()
        assert not errors, errors
        context.close()
        print(f'PASS: {mode}')
    browser.close()
