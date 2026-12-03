"""Archivos de prueba ficticios, siempre generados en memoria."""
import base64
import json
import sys
import unittest
from datetime import date, datetime
from io import BytesIO
from pathlib import Path
from unittest.mock import Mock, patch
from openpyxl import Workbook
from openpyxl.utils.datetime import to_excel

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from payroll_import import analyze, company_key, mapping, merge_payrolls, parse_with_config


def book_bytes(tables, merged=False):
    book = Workbook()
    book.remove(book.active)
    for name, rows in tables.items():
        sheet = book.create_sheet(name)
        for row in rows:
            sheet.append(row)
        if merged:
            sheet.merge_cells('A1:C1')
    output = BytesIO()
    book.save(output)
    book.close()
    return output.getvalue()


def config(analysis):
    return {'sheets': [{k: sheet[k] for k in ('name', 'headerRow', 'firstRow', 'lastRow', 'columns')} for sheet in analysis['sheets']]}


def person(cedula, company, name):
    return {'cedula': cedula, 'company': company, 'name': name}



class PayrollImportTests(unittest.TestCase):
    def test_title_date_offset_and_separate_names(self):
        rows = [['LOGO'], ['Nómina ficticia'], [datetime(2026, 11, 30)], [], [], [],
                [None, None, 'CÉDULA', 'APELLIDOS', 'NOMBRES', 'CARGO', 'ÁREA', 'OBRA'],
                [None, None, 123456789, 'Muñoz', 'Inés', 'Ingeniera', 'Técnico', '123-Obra ficticia-Genérico']]
        raw = book_bytes({'Personal': rows})
        analysis = analyze(raw, 'test.xlsx')
        sheet = analysis['sheets'][0]
        assert (sheet['headerRow'], sheet['firstRow'], sheet['lastRow'], sheet['columns']['cedula']) == (7, 8, 8, 2)
        assert sheet['rows'][2][0] == '2026-11-30'
        assert sheet['rows'][7][2] == '123456789'
        result = parse_with_config(raw, 'test.xlsx', config(analysis), 'CFMQ')
        assert result['people'] == [{'cedula': '0123456789', 'name': 'Muñoz Inés', 'position': 'Ingeniera', 'area': 'TECNICO',
                                     'project': {'code': '123', 'name': 'Obra ficticia', 'homologated': True}, 'company': 'CFMQ'}]


    def test_two_header_rows_and_two_sheets_sum(self):
        raw = book_bytes({'A': [['DATOS PERSONALES'], ['C.I.', 'NOMBRES'], ['0123456789', 'Inés']],
                          'B': [[], ['DOCUMENTO', 'EMPLEADO', 'EMPRESA'], ['0223456789', 'Álvaro', 'GEOFORCE']]}, merged=True)
        analysis = analyze(raw, 'multi.xlsm')
        assert [s['headerRow'] for s in analysis['sheets']] == [2, 2]
        result = parse_with_config(raw, 'multi.xlsm', config(analysis), 'CFMQ')
        assert len(result['people']) == 2
        assert [p['company'] for p in result['people']] == ['CFMQ', 'GEOFORCE']


    def test_csv_cp1252_totals_repeated_header_duplicates_invalid_and_exit(self):
        raw = ('Cédula;Nombres;Cargo;Fecha de salida\r\n'
               '0123456789;Inés;Técnica;-\r\n'
               'Cédula;Nombres;Cargo;Fecha de salida\r\n'
               ';TOTAL;;\r\n'
               '0123456789;Inés actualizada;;\r\n'
               '0223456789;Álvaro;Operador;01/01/2025\r\n'
               '123;Inválido;;\r\n'
               'AB12345;Pasaporte;Ingeniera;2027-01-01\r\n').encode('cp1252')
        analysis = analyze(raw, 'ficticia.csv')
        result = parse_with_config(raw, 'ficticia.csv', config(analysis), 'CFMQ', date(2026, 12, 3))
        assert result['stats'] == {'rowsRead': 5, 'validPeople': 2, 'invalidCedulas': [{'sheet': 'ficticia', 'row': 7, 'value': '123'}],
                                   'duplicates': 1, 'withoutPosition': 1, 'withoutName': 0, 'pastExit': 1}
        assert result['people'][0]['name'] == 'Inés actualizada'
        assert result['people'][1]['documentType'] == 'otro documento'


    def test_exit_date_formats(self):
        for end in [datetime(2025, 1, 1), to_excel(datetime(2025, 1, 1)), '01/01/2025', '2025-01-01']:
            raw = book_bytes({'A': [['CEDULA', 'NOMBRE', 'F. SALIDA'], ['0123456789', 'Inés', end], ['0223456789', 'Álvaro', datetime(2026, 12, 3)]]})
            result = parse_with_config(raw, 'test.xlsx', config(analyze(raw, 'test.xlsx')), 'CFMQ', date(2026, 12, 3))
            assert result['stats']['pastExit'] == 1
            assert len(result['people']) == 1


    def test_other_delimiters_and_ruc(self):
        for sep in [',', '\t', '|']:
            raw = f'IDENTIFICACION{sep}NOMBRE COMPLETO\n1799999999001{sep}Persona ficticia'.encode('utf-8-sig')
            result = parse_with_config(raw, 'test.txt', config(analyze(raw, 'test.txt')), 'CFMQ')
            assert result['people'][0]['cedula'] == '1799999999001'


    def test_xls_rejected_and_required_columns(self):
        with self.assertRaisesRegex(ValueError, 'Guarda el archivo como .xlsx'):
            analyze(b'', 'antiguo.xls')
        raw = b'CEDULA,CARGO\n0123456789,Ingeniera'
        with self.assertRaisesRegex(ValueError, 'obligatorias'):
            parse_with_config(raw, 'test.csv', config(analyze(raw, 'test.csv')), 'CFMQ')
        raw = b'CEDULA,NOMBRE\n0123456789,\n0223456789,Ines'
        parsed = parse_with_config(raw, 'test.csv', config(analyze(raw, 'test.csv')), 'CFMQ')
        assert (parsed['stats']['withoutName'], parsed['stats']['validPeople']) == (1, 1)


    def test_exact_mapping_wins_no_reused_columns_and_override(self):
        assert mapping(['FECHA DE INGRESO', 'NOMBRE COMPLETO', 'CENTRO DE COSTO', 'CEDULA']) == {'startDate': 0, 'name': 1, 'costCenter': 2, 'cedula': 3}
        raw = b'CEDULA,NOMBRE\n0123456789,Ines\nDOCUMENTO,EMPLEADO\n0223456789,Alvaro'
        sheet = analyze(raw, 'test.csv', {'test': 3})['sheets'][0]
        assert sheet['headerRow'] == 3 and sheet['firstRow'] == 4
        bad = config(analyze(raw, 'test.csv'))
        bad['sheets'][0]['columns']['name'] = 0
        with self.assertRaisesRegex(ValueError, 'repetidas'):
            parse_with_config(raw, 'test.csv', bad, 'CFMQ')


    def test_merge_company_replacement_and_latest_document_wins(self):
        loads = [
            {'filename': 'general.xlsx', 'uploadedAt': '2026-12-02', 'people': [person('1', 'METRO DE QUITO', 'Vieja'), person('2', 'RIPCONCIV CIA. LTDA', 'General'), person('3', 'GEOFORCE', 'General duplicada')]},
            {'filename': 'cfmq.csv', 'company': 'CFMQ', 'uploadedAt': '2026-12-01', 'people': [person('4', 'CFMQ', 'Nueva'), person('3', 'CFMQ', 'Anterior')]},
            {'filename': 'geo.csv', 'company': 'GEOFORCE', 'uploadedAt': '2026-12-03', 'people': [person('3', 'GEOFORCE S.A.', 'Reciente')]},
            {'filename': 'mala.csv', 'company': 'RIPCONCIV', 'error': 'Carga dañada'},
        ]
        result = merge_payrolls(loads)
        assert {p['cedula']: p['name'] for p in result['people']} == {'2': 'General', '3': 'Reciente', '4': 'Nueva'}
        assert len(result['files']) == 4 and any(f['error'] for f in result['files'])
        assert company_key('Consorcio Ferroviario Metro de Quito') == company_key('CFMQ')
        assert company_key('RIPCONCIV CIA. LTDA') == company_key('RIPCONCIV')


    def test_general_newer_than_other_company_wins_same_document(self):
        loads = [{'uploadedAt': '2026-12-03', 'people': [person('1', 'RIPCONCIV', 'General reciente')]},
                 {'uploadedAt': '2026-12-01', 'company': 'CFMQ', 'people': [person('1', 'CFMQ', 'Anterior')]}]
        assert merge_payrolls(loads)['people'][0]['name'] == 'General reciente'


    def test_refresh_carries_file_sources(self):
        from hardware_service import refresh
        merged = merge_payrolls([{'company': 'CFMQ', 'filename': 'test.csv', 'uploadedAt': '2026-12-03', 'people': []}])
        with patch('hardware_service.fetch_mesa', return_value={}), patch('hardware_service.fetch_graph', return_value={}), patch('hardware_service.build_snapshot') as build:
            refresh(lambda: merged, '', '', lambda: '')
        assert build.call_args.args[4]['nomina']['files'][0]['filename'] == 'test.csv'

    def request(self, method='POST', data=None, params=None):
        import azure.functions as func
        return func.HttpRequest(method=method, url='http://local/api/hardware/nomina', params=params or {},
                                headers={'Content-Type': 'application/json'}, body=json.dumps(data or {}).encode('utf-8'))

    def payload(self):
        raw = 'Cédula;Nombres;Área\n0123456789;Inés;Técnico'.encode('utf-8')
        return {'base64': base64.b64encode(raw).decode('ascii'), 'filename': 'ficticia.csv', 'company': 'CFMQ',
                'config': config(analyze(raw, 'ficticia.csv'))}, raw

    def test_analyze_and_validate_do_not_write(self):
        import function_app as app
        data, _ = self.payload()
        for configured in (True, False):
            body = data if configured else {k: v for k, v in data.items() if k != 'config'}
            with patch.object(app, '_hardware_full', return_value=({}, None)), patch.object(app, '_hardware_blob') as blob:
                response = app.hardware_nomina_analyze.build().get_user_function()(self.request(data=body))
            assert response.status_code == 200
            result = json.loads(response.get_body())
            assert result['stats']['validPeople'] == 1 if configured else result['bestSheet'] == 'ficticia'
            blob.assert_not_called()

    def test_company_upload_metadata_and_list_without_content(self):
        import function_app as app
        data, raw = self.payload()
        stored = {}
        def blob(name):
            client = Mock()
            client.upload_blob.side_effect = lambda content, **kwargs: stored.update({name: content})
            return client
        with patch.object(app, '_hardware_full', return_value=({}, None)), patch.object(app, 'get_caller', return_value={'email': 'ficticio@example.test'}), \
                patch.object(app, '_hardware_blob', side_effect=blob), patch.object(app, '_hardware_refresh', return_value={'kpis': {}}) as refresh:
            response = app.hardware_nomina.build().get_user_function()(self.request(data=data))
        assert response.status_code == 200 and stored['nomina/cfmq.csv'] == raw
        metadata = json.loads(stored['nomina/cfmq.json'])
        assert metadata['company'] == 'CFMQ' and metadata['stats']['validPeople'] == 1
        assert metadata['uploadedBy'] == 'ficticio@example.test' and metadata['config'] == data['config']
        refresh.assert_called_once()
        with patch.object(app, '_hardware_full', return_value=({}, None)), patch.object(app, '_hardware_payroll_loads', return_value=[{**metadata, '_blob': 'nomina/cfmq.csv'}]):
            response = app.hardware_nomina_loads.build().get_user_function()(self.request(method='GET'))
        load = json.loads(response.get_body())['loads'][0]
        assert 'config' not in load and '_blob' not in load and 'base64' not in load

    def test_delete_only_selected_company_and_permissions(self):
        import function_app as app
        blob = Mock()
        with patch.object(app, '_hardware_full', return_value=({}, None)), patch.object(app, '_hardware_blob', return_value=blob) as storage, \
                patch.object(app, '_hardware_refresh', return_value={'kpis': {}}) as refresh:
            response = app.hardware_nomina_loads.build().get_user_function()(self.request(method='DELETE', params={'company': 'METRO DE QUITO'}))
        assert response.status_code == 200
        assert {call.args[0] for call in storage.call_args_list} == {'nomina/cfmq' + ext for ext in ('.json', '.xlsx', '.xlsm', '.csv', '.txt')}
        refresh.assert_called_once()
        with patch.object(app, '_hardware_full', return_value=(None, app.err('Sin permiso', 403))), patch.object(app, '_hardware_blob') as storage:
            for endpoint in (app.hardware_nomina, app.hardware_nomina_analyze, app.hardware_nomina_loads):
                assert endpoint.build().get_user_function()(self.request()).status_code == 403
            storage.assert_not_called()

    def test_corrupt_company_does_not_replace_general_or_break_others(self):
        import function_app as app
        from test_hardware import workbook
        general = workbook([['0123456789', 'Inés general', 'Técnica', None, None, '123-Ficticio', 'TECNICO', None, None, 'CFMQ'],
                            ['0223456789', 'Álvaro general', 'Técnico', None, None, '123-Ficticio', 'TECNICO', None, None, 'RIPCONCIV CIA. LTDA']])
        data, raw = self.payload()
        def blob(name):
            client = Mock()
            stream = client.download_blob.return_value
            stream.properties.last_modified = datetime(2026, 12, 1)
            stream.readall.return_value = {'nomina.xlsx': general, 'nomina/cfmq.csv': raw, 'nomina/ripconciv.csv': b'ilegible'}[name]
            return client
        loads = [{'company': 'CFMQ', 'filename': 'ficticia.csv', '_blob': 'nomina/cfmq.csv', 'config': data['config'], 'uploadedAt': '2026-12-03'},
                 {'company': 'RIPCONCIV', 'filename': 'mala.csv', '_blob': 'nomina/ripconciv.csv', 'config': data['config']}]
        with patch.object(app, '_hardware_payroll_loads', return_value=loads), patch.object(app, '_hardware_blob', side_effect=blob):
            result = app._hardware_read_payroll()
        assert {p['name'] for p in result['people']} == {'Inés', 'Álvaro general'}
        assert next(f for f in result['files'] if f['company'] == 'RIPCONCIV')['error']

    def test_limits_and_clear_xls_error(self):
        import function_app as app
        large = {'base64': base64.b64encode(b'x' * (10 * 1024 * 1024 + 1)).decode('ascii'), 'filename': 'test.csv'}
        with patch.object(app, '_hardware_full', return_value=({}, None)), patch.object(app, '_hardware_blob') as storage:
            for endpoint in (app.hardware_nomina, app.hardware_nomina_analyze):
                response = endpoint.build().get_user_function()(self.request(data=large))
                assert response.status_code == 413
            data = {'base64': 'eA==', 'filename': 'antiguo.xls'}
            response = app.hardware_nomina_analyze.build().get_user_function()(self.request(data=data))
            assert response.status_code == 400 and 'Guarda el archivo como .xlsx' in response.get_body().decode('utf-8')
            storage.assert_not_called()

    def test_company_prefix_matches_configurable_short_name(self):
        result = merge_payrolls([{'people': [person('1', 'Empresa Ficticia S.A.', 'General')]},
                                {'company': 'Empresa Ficticia', 'people': [person('2', 'Empresa Ficticia', 'Específica')]}])
        assert [p['name'] for p in result['people']] == ['Específica']

    def test_metadata_listing_isolates_damaged_manifest(self):
        import function_app as app
        prefix = f"{app.CONFIG_PREFIX.strip('/')}/hardware/nomina/"
        service = Mock()
        service.get_container_client.return_value.list_blobs.return_value = [
            Mock(name='ignored'), Mock(name='ignored'), Mock(name='ignored')]
        # Mock.name es reservado; los blobs reales exponen un atributo de texto.
        blobs = service.get_container_client.return_value.list_blobs.return_value
        for blob, path in zip(blobs, ('cfmq.json', 'rota.json', 'cfmq.csv')):
            blob.name = prefix + path
        data, _ = self.payload()
        meta = {k: data[k] for k in ('company', 'filename', 'config')}
        meta.update({'uploadedAt': '2026-12-03', 'stats': {'validPeople': 1}})
        def storage(name):
            client = Mock()
            client.download_blob.return_value.readall.return_value = json.dumps(meta).encode('utf-8') if name == 'nomina/cfmq.json' else b'no es json'
            return client
        with patch.object(app, 'get_blob_service', return_value=service), patch.object(app, '_hardware_blob', side_effect=storage) as blob:
            loads = app._hardware_payroll_loads()
        assert len(loads) == 2 and loads[0]['company'] == 'CFMQ'
        assert loads[1]['company'] == 'rota' and loads[1]['error']
        assert all(call.args[0].endswith('.json') for call in blob.call_args_list)

