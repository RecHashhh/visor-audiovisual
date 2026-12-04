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
            if path == 'hardware/access/invite':
                route.fulfill(json={'status': 'pending', 'label': 'Invitación pendiente'})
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
            'hardware/views': {'views': [{'id': 'guardada', 'name': 'Vista conservada', 'measure': 'equipment', 'dimension': 'type', 'split': '', 'kind': 'bars', 'top': 10}]}, 'hardware/access': access,
            'hardware/access/status': {'status': 'missing', 'label': 'No está en el tenant'},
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
    email = page.get_by_role('textbox', name='Correo o dominio de la regla 1', exact=True)
    email.fill('ti@demo.example')
    invite = page.get_by_role('button', name='Invitar', exact=True)
    expect(invite).to_be_visible()
    assert invite.locator('xpath=ancestor::td').get_attribute('data-label') == 'Acciones'
    expect(page.locator('.hx-pill-warn').filter(has_text='No está en el tenant')).to_be_visible()
    invite.click()
    expect(page.get_by_text('Invitación pendiente', exact=True)).to_be_visible()
    page.get_by_role('button', name='Descartar', exact=True).click()
    page.get_by_role('combobox', name='Empresas de la regla 1', exact=True).click()
    popup = page.locator('.hx-select-floating')
    assert popup.evaluate("el => el.matches(':popover-open')")
    option = page.get_by_role('option', name='Empresa Demo', exact=True)
    option.click()
    expect(option).to_have_attribute('aria-selected', 'false')
    option.click()
    expect(option).to_have_attribute('aria-selected', 'true')
    page.get_by_role('searchbox', name='Buscar en Empresas de la regla 1').fill('consulta temporal')
    page.get_by_role('button', name='Agregar regla', exact=True).click()
    expect(page.get_by_role('combobox', name='Empresas de la regla 1', exact=True)).to_contain_text('Ninguna empresa')
    expect(page.get_by_role('combobox', name='Empresas de la regla 2', exact=True)).to_contain_text('1 seleccionado')
    page.get_by_role('button', name='Descartar', exact=True).click()
    section(page, 'Empresas del grupo')
    name.fill('Empresa editada')
    dialogs = []

    def dismiss(dialog):
        dialogs.append(dialog.message)
        dialog.dismiss()

    page.on('dialog', dismiss)
    for link in [page.get_by_role('link', name='Volver al tablero'), page.get_by_role('link', name='Volver al Hub')]:
        link.click()
        expect(name).to_have_value('Empresa editada')
        assert 'config' in page.url
        assert page.locator('#service-transition').count() == 0
    section(page, 'Tipos de equipo')
    expect(name).to_have_value('Empresa editada')
    assert len(dialogs) == 3
    page.remove_listener('dialog', dismiss)
    page.get_by_role('button', name='Descartar', exact=True).click()

    section(page, 'Tipos de equipo')
    page.get_by_role('button', name='Quitar Laptop del tablero', exact=True).click()
    expect(page.get_by_role('button', name='Guardar cambios', exact=True)).to_be_disabled()
    expect(page.locator('.hx-pill-bad').filter(has_text='No')).to_be_visible()
    page.get_by_role('button', name='Descartar', exact=True).click()
    section(page, 'Cargos excluidos')
    page.get_by_role('searchbox', name='Buscar cargo', exact=True).fill('Analista')
    page.get_by_role('button', name='Agregar cargo', exact=True).click()
    expect(page.get_by_role('button', name='Volver a contar Analista', exact=True)).to_be_visible()
    page.get_by_role('button', name='Descartar', exact=True).click()
    section(page, 'Consorcios')
    page.get_by_role('button', name='Agregar consorcio', exact=True).click()
    expect(page.get_by_role('button', name='Guardar cambios', exact=True)).to_be_disabled()
    assert page.locator('[aria-invalid="true"][aria-describedby]').count() >= 2
    page.get_by_role('button', name='Descartar', exact=True).click()

    for width in [1906, 1366, 390]:
        page.set_viewport_size({'width': width, 'height': 900})
        for label in ['Accesos por empresa', 'Empresa por factura', 'Empresas del grupo', 'Consorcios', 'Correcciones de empresa', 'Tipos de equipo', 'Cargos excluidos', 'Precios de licencias', 'Funciones opcionales']:
            section(page, label)
            page.screenshot(animations='disabled', path=str(OUT / f'{width}-{label.split()[0]}.png'))
            assert page.locator('.hwc-main th:not([scope="col"])').count() == 0
            assert page.locator('.hwc-main .hwc-rule, .hwc-main .hwc-stats, .hwc-main .hwc-note').count() == 0
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), (width, label,
                page.evaluate("""[...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(el).position !== 'fixed').slice(0, 12).map(el => [el.tagName, el.className, Math.round(el.getBoundingClientRect().width)])"""))
    assert not errors, errors
    assert all('_key' not in json.dumps(body) for _, body in writes)
    page.set_viewport_size({'width': 1366, 'height': 900})
    page.locator('.topbar button[aria-label="Cambiar a tema oscuro"]').click()
    for label in ['Accesos por empresa', 'Precios de licencias', 'Funciones opcionales']:
        section(page, label)
        page.screenshot(animations='disabled', path=str(OUT / f'admin-dark-{label.split()[0]}.png'))
    context.close()
    print('PASS: guardados, validación, filtros estables, identidad de filas, navegación y 27 vistas adaptables')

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

    context, page, errors, writes = run(browser)
    section(page, 'Funciones opcionales')
    switch = page.get_by_role('switch', name='Mis tarjetas en el Resumen')
    expect(switch).to_have_attribute('aria-checked', 'false')
    switch.click()
    page.get_by_role('button', name='Descartar', exact=True).click()
    expect(switch).to_have_attribute('aria-checked', 'false')
    switch.click()
    page.get_by_role('button', name='Guardar cambios', exact=True).click()
    clean(page)
    page.get_by_role('link', name='Volver al tablero').click()
    expect(page.get_by_role('heading', name='Mis tarjetas', exact=True)).to_be_visible()
    page.get_by_role('tab', name='Explorar', exact=True).click()
    expect(page.get_by_role('button', name='Agregar al resumen')).to_be_visible()
    page.get_by_role('link', name='Configuración', exact=True).click()
    section(page, 'Funciones opcionales')
    page.get_by_role('switch', name='Mis tarjetas en el Resumen').click()
    page.get_by_role('button', name='Guardar cambios', exact=True).click()
    clean(page)
    page.get_by_role('link', name='Volver al tablero').click()
    expect(page.get_by_role('heading', name='Mis tarjetas', exact=True)).to_have_count(0)
    page.get_by_role('tab', name='Explorar', exact=True).click()
    expect(page.get_by_role('button', name='Agregar al resumen')).to_have_count(0)
    assert not any(path == 'hardware/views' for path, _ in writes), writes
    # Tabla de Explorar: selección, columnas, búsqueda y archivo real de Excel.
    table_panel = page.locator('.hx-explorer-grid .hw-table-section')
    table_panel.get_by_role('checkbox', name='Seleccionar las filas de esta página').check()
    expect(table_panel.get_by_role('status')).to_contain_text('1 filas seleccionadas')
    table_panel.get_by_text('Columnas', exact=True).click()
    table_panel.get_by_role('checkbox', name='Total', exact=True).uncheck()
    expect(table_panel.get_by_role('columnheader', name='Total', exact=True)).to_have_count(0)
    table_panel.get_by_role('checkbox', name='Total', exact=True).check()
    table_panel.get_by_text('Columnas', exact=True).click()
    table_panel.get_by_role('textbox', name='Buscar en Datos del gráfico').fill('sin coincidencias')
    expect(table_panel.get_by_text('Sin registros', exact=True)).to_be_visible()
    table_panel.get_by_role('textbox', name='Buscar en Datos del gráfico').fill('')
    with page.expect_download() as pending_download:
        table_panel.get_by_role('button', name='Exportar Excel', exact=True).click()
    import xml.etree.ElementTree as ET
    xml = ET.parse(pending_download.value.path())
    assert xml.getroot().tag.endswith('Workbook')
    assert any(node.text == 'LAPTOP' for node in xml.iter())
    for width in [1366, 390]:
        page.set_viewport_size({'width': width, 'height': 900})
        for label in ['Resumen', 'Estado de equipos', 'Compras', 'Bajas y vida útil', 'Seguros y garantías', 'Personas', 'Licencias', 'Proyectos', 'Calidad de datos', 'Explorar', 'Cierre mensual']:
            page.get_by_role('tab', name=label, exact=True).click()
            page.screenshot(animations='disabled', path=str(OUT / f'redesign-{width}-{label.split()[0]}.png'))
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), (width, label)
            assert page.locator('th:not([scope])').count() == 0
            if width == 1366:
                assert page.locator('.hx-kpi').evaluate_all('els => els.every(el => el.scrollWidth <= el.clientWidth)'), label
    page.set_viewport_size({'width': 1366, 'height': 900})
    page.get_by_role('tab', name='Resumen', exact=True).click()
    assert page.locator('.hx-kpi').count() == 7
    assert page.locator('.hx-kpi').evaluate_all("els => els.every(el => el.scrollWidth <= el.clientWidth)")
    legend = page.locator('.hx-legend-toggle').first
    expect(legend).to_have_attribute('aria-pressed', 'true')
    legend.click()
    expect(legend).to_have_attribute('aria-pressed', 'false')
    legend.click()
    expect(legend).to_have_attribute('aria-pressed', 'true')
    page.locator('.topbar button[aria-label="Cambiar a tema oscuro"]').click()
    page.wait_for_timeout(200)
    page.screenshot(animations='disabled', path=str(OUT / 'redesign-dark.png'))
    assert not errors, errors
    context.close()
    print('PASS: funciones opcionales, descarte, persistencia, tarjetas conservadas, 22 vistas sin desborde y tema oscuro')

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
