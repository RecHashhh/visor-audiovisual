"""Configuración de empresas: datos ficticios y Graph simulado."""
import copy
import json
import sys
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hardware_companies import CORRECTION_SOURCE, apply_company_settings
from hardware_access import scope_snapshot
from hardware_preferences import validate_settings
from hardware_snapshot import consortium, build_snapshot

A, B = '1111111111111', '2222222222222'
RULE = {'shortName': 'ALFA', 'keywords': ['OBRA DE PRUEBA', 'OTRA OBRA'], 'requiresConsorcio': True, 'ruc': 'consorcio:ALFA'}
BASE = {'excludedPositions': [], 'groupCompanies': [{'ruc': A, 'shortName': 'Empresa A'}, {'ruc': B, 'shortName': 'Empresa B'}],
        'consortia': [RULE], 'companyAliases': [], 'equipmentCompanies': []}


class CompanySettingsTest(unittest.TestCase):
    def test_validation_normalizes_and_preserves_empty_lists(self):
        data = {**BASE, 'companyAliases': [{'text': '  Empresa antigua  ', 'ruc': A}, {'text': '2', 'ruc': ''}],
                'equipmentCompanies': [{'codes': [' EQ-01 ', 'SERIE-02'], 'ruc': B, 'reason': ' Compra corregida '}]}
        result = validate_settings(data)
        self.assertEqual(result['companyAliases'][0]['text'], 'Empresa antigua')
        self.assertEqual(result['equipmentCompanies'][0], {'codes': ['EQ-01', 'SERIE-02'], 'ruc': B, 'reason': 'Compra corregida'})
        self.assertEqual(validate_settings({**BASE, 'consortia': []})['consortia'], [])
        self.assertEqual(validate_settings(BASE)['companyAliases'], [])

    def test_invalid_rules_and_duplicates_are_rejected(self):
        patches = [
            {'consortia': None}, {'consortia': [RULE, RULE]}, {'consortia': [{**RULE, 'keywords': []}]},
            {'consortia': [{**RULE, 'keywords': [None]}]}, {'consortia': [{**RULE, 'requiresConsorcio': 'sí'}]},
            {'consortia': [{**RULE, 'keywords': ['---']}]}, {'consortia': [{**RULE, 'ruc': {}}]},
            {'consortia': [{**RULE, 'ruc': 'consorcio:AJENO'}]}, {'consortia': [{**RULE, 'ruc': '3333333333333'}]},
            {'companyAliases': [{'text': 'Ántigua S.A.', 'ruc': A}, {'text': 'antigua sa', 'ruc': B}]},
            {'companyAliases': [{'text': 'Empresa antigua', 'ruc': 'consorcio:AJENO'}]},
            {'companyAliases': [{'text': '', 'ruc': ''}]}, {'equipmentCompanies': [{'codes': [], 'ruc': A, 'reason': 'Prueba'}]},
            {'equipmentCompanies': [{'codes': ['EQ-1', 'eq-1'], 'ruc': A, 'reason': 'Prueba'}]},
            {'equipmentCompanies': [{'codes': ['EQ-1'], 'ruc': A, 'reason': ''}]},
            {'equipmentCompanies': [{'codes': ['EQ-1'], 'ruc': None, 'reason': 'Prueba'}]},
            {'equipmentCompanies': [{'codes': ['EQ-1'], 'ruc': {}, 'reason': 'Prueba'}]},
        ]
        for data in patches:
            with self.subTest(data=data), self.assertRaises(ValueError):
                validate_settings({**BASE, **data})

    def test_configurable_consortium_requires_whole_word_and_supports_group_destination(self):
        self.assertIsNone(consortium('OBRA DE PRUEBA', [RULE]))
        self.assertIsNone(consortium('PRECONSORCIO OBRA DE PRUEBA', [RULE]))
        self.assertEqual(consortium('consorcio otra obra', [RULE]), 'ALFA')
        self.assertEqual(consortium('OBRA DE PRUEBA', [{**RULE, 'requiresConsorcio': False}]), 'ALFA')
        self.assertEqual(consortium('CONSORCIO OTRA OBRA', [{**RULE, 'ruc': A}], BASE['groupCompanies']), 'Empresa A')
        self.assertIsNone(consortium('OBRA DE PRUEBA', []))
        self.assertIsNone(consortium('CONSORCIO OTRA OBRA', []))

    def test_explicit_ruc_is_kept_and_wins_over_a_conflicting_name(self):
        photo = {'items': [{'id': 1, 'companies': ['Empresa A'], 'companyRucs': [B], 'companySource': 'RIP_TIC'}]}
        result = apply_company_settings(photo, BASE)
        self.assertEqual(result['items'][0]['companyRucs'], [B])
        self.assertEqual(scope_snapshot(photo, {'companies': [A]}, BASE)['items'], [])
        self.assertEqual(len(scope_snapshot(photo, {'companies': [B]}, BASE)['items']), 1)

    def test_equipment_codes_do_not_match_internal_database_ids(self):
        photo = {'items': [{'id': 1, 'code': 'OTRO', 'companies': [{ 'name': 'Empresa A', 'ruc': A }], 'companySource': 'RIP_TIC'}]}
        settings = {**BASE, 'equipmentCompanies': [{'codes': ['1'], 'ruc': B, 'reason': 'Prueba'}]}
        self.assertEqual(apply_company_settings(photo, settings)['items'][0]['companyRucs'], [A])

    def test_payroll_alias_keeps_invoice_priority(self):
        photo = {'items': [{'id': 1, 'companies': ['Antigua'], 'companySource': 'Custodio (nómina)', 'invoice': 'F-PRUEBA'}]}
        settings = {**BASE, 'companyAliases': [{'text': 'Antigua', 'ruc': A}], 'invoiceCompanies': [{'invoice': 'F-PRUEBA', 'ruc': B}]}
        result = apply_company_settings(photo, settings)['items'][0]
        self.assertEqual(result['companySource'], CORRECTION_SOURCE)
        self.assertTrue(result['companyInvoiceEligible'])
        self.assertEqual(scope_snapshot(photo, {'companies': [A]}, settings)['items'], [])
        self.assertEqual(len(scope_snapshot(photo, {'companies': [B]}, settings)['items']), 1)

    def test_immediate_aliases_equipment_priority_and_scope_do_not_mutate_source(self):
        photo = {'items': [
            {'id': 1, 'code': 'EQ-1', 'companies': ['Empresa antigua'], 'companySource': 'RIP_TIC', 'invoice': 'F-1'},
            {'id': 2, 'serial': 'SERIE-2', 'companies': ['Empresa antigua'], 'companySource': 'RIP_TIC'},
            {'id': 3, 'companies': ['2'], 'companySource': 'RIP_TIC', 'ripProject': 'CONSORCIO OTRA OBRA'},
            {'id': 4, 'companies': ['Empresa antigua'], 'companySource': 'Custodio (nómina)'},
        ]}
        original = copy.deepcopy(photo)
        settings = {**BASE, 'companyAliases': [{'text': 'Empresa antigua', 'ruc': A}, {'text': '2', 'ruc': ''}],
                    'equipmentCompanies': [{'codes': ['eq-1', 'serie-2'], 'ruc': B, 'reason': 'Prueba'}],
                    'invoiceCompanies': [{'invoice': 'F-1', 'ruc': A}]}
        result = apply_company_settings(photo, settings)
        self.assertEqual([r['companyRucs'] for r in result['items']], [[B], [B], ['consorcio:ALFA'], [A]])
        self.assertEqual(result['items'][0]['companySource'], CORRECTION_SOURCE)
        self.assertEqual(result['items'][3]['companySource'], CORRECTION_SOURCE)
        self.assertEqual(photo, original)
        self.assertEqual([i['id'] for i in scope_snapshot(photo, {'companies': [B]}, settings)['items']], [1, 2])
        self.assertEqual([i['id'] for i in scope_snapshot(photo, {'companies': [A]}, settings)['items']], [4])
        self.assertEqual([i['id'] for i in scope_snapshot(photo, {'companies': ['consorcio:ALFA']}, settings)['items']], [3])
        restored = apply_company_settings(result, BASE)
        self.assertEqual(restored['items'][0]['companies'][0]['name'], 'Empresa antigua')

    def test_new_snapshot_keeps_all_sources_and_recovers_payroll_without_refresh(self):
        mesa = {'items': [{'id': 1, 'code': 'EQ-1', 'companies': ['Ignorar'], 'type': 'LAPTOP'}],
                'assignments': [{'itemId': 1, 'cedula': '1234567890', 'projectName': 'OBRA DE PRUEBA'}]}
        payroll = [{'cedula': '1234567890', 'name': 'Persona ficticia', 'company': 'Empresa antigua', 'area': '',
                    'position': '', 'project': {'code': '', 'name': '', 'homologated': False}}]
        photo = build_snapshot(mesa, payroll, settings=BASE)
        settings = {**BASE, 'companyAliases': [{'text': 'Ignorar', 'ruc': ''}, {'text': 'Empresa antigua', 'ruc': B}]}
        self.assertEqual(apply_company_settings(photo, settings)['items'][0]['companyRucs'], [B])
        self.assertEqual(photo['items'][0]['companyInputs']['rip'], ['Ignorar'])

    def test_get_full_and_scoped_apply_current_settings_on_cached_photo(self):
        import azure.functions as func
        import function_app as app
        req = func.HttpRequest(method='GET', url='http://local/api/hardware', body=b'')
        photo = {'items': [{'id': 1, 'code': 'EQ-1', 'companies': ['Empresa A'], 'companySource': 'RIP_TIC'}], 'generatedAt': '2026-12-01T00:00:00Z'}
        settings = {**BASE, 'equipmentCompanies': [{'codes': ['EQ-1'], 'ruc': B, 'reason': 'Prueba'}]}
        with patch.object(app, '_hardware_cached', photo), patch.object(app, '_hardware_cached_at', time.monotonic()), \
                patch.object(app, '_hardware_settings', return_value=settings), patch.object(app, 'require_perms') as perms:
            for scope in (None, {'companies': [B]}, {'companies': [A]}):
                perms.return_value = ({'hardwareScope': scope}, None)
                response = app.hardware_get.build().get_user_function()(req)
                items = json.loads(response.get_body())['items']
                self.assertEqual(len(items), 0 if scope == {'companies': [A]} else 1)
                if items:
                    self.assertEqual(items[0]['companySource'], CORRECTION_SOURCE)

    def test_response_cache_changes_when_settings_change_without_refresh(self):
        import function_app as app
        photo = {'items': [{'id': 1, 'code': 'EQ-1', 'companies': [{ 'name': 'Empresa A', 'ruc': A }], 'companySource': 'RIP_TIC'}]}
        settings = {**BASE, 'equipmentCompanies': [{'codes': ['EQ-1'], 'ruc': B, 'reason': 'Prueba'}]}
        with patch.object(app, '_hardware_body', None):
            first = json.loads(app._hardware_response(photo, False, BASE).get_body())
            second = json.loads(app._hardware_response(photo, False, settings).get_body())
            restored = json.loads(app._hardware_response(photo, False, BASE).get_body())
        self.assertEqual(first['items'][0]['companyRucs'], [A])
        self.assertEqual(second['items'][0]['companyRucs'], [B])
        self.assertEqual(restored['items'][0]['companyRucs'], [A])


class DirectoryEndpointsTest(unittest.TestCase):
    def call(self, invite=False, email='persona@example.test'):
        import azure.functions as func
        import function_app as app
        request = func.HttpRequest(method='POST' if invite else 'GET', url='http://local/api/hardware/access',
                                  params={'email': email}, body=json.dumps({'email': email}).encode())
        endpoint = app.hardware_access_invite if invite else app.hardware_access_status
        return endpoint.build().get_user_function()(request)

    def test_permission_is_checked_before_graph(self):
        import function_app as app
        with patch.object(app, 'require_perms', return_value=({'caps': {'hardware': True}}, None)), \
                patch.object(app.uploader, '_get_graph_token') as token:
            for invite in (False, True):
                self.assertEqual(self.call(invite).status_code, 403)
            token.assert_not_called()

    def test_statuses_search_all_email_fields_and_escape_odata(self):
        import function_app as app
        for users, expected in [([], 'missing'), ([{'userType': 'Member'}], 'allowed'),
            ([{'userType': 'Guest', 'externalUserState': 'Accepted'}], 'allowed'),
            ([{'userType': 'Guest', 'externalUserState': 'PendingAcceptance'}], 'pending'),
            ([{'userType': 'Member', 'accountEnabled': False}], 'disabled')]:
            with self.subTest(expected=expected), patch.object(app, 'require_perms', return_value=({'caps': {'hardwareAdmin': True}}, None)), \
                    patch.object(app.uploader, '_get_graph_token', return_value='fake-token'), \
                    patch('hardware_directory.requests.get', return_value=Mock(json=lambda: {'value': users})) as get:
                response = self.call(email="o'prueba@example.test")
                self.assertEqual(json.loads(response.get_body())['status'], expected)
                query = get.call_args.kwargs['params']['$filter']
                self.assertIn("mail eq 'o''prueba@example.test'", query)
                self.assertIn('otherMails/any', query)
                self.assertIn('userPrincipalName eq', query)

    def test_invite_success_and_graph_403(self):
        import function_app as app
        from hardware_directory import ENTRA_USERS_URL, INVITE_PERMISSION_ERROR
        for code in (201, 403):
            with self.subTest(code=code), patch.object(app, 'require_perms', return_value=({'caps': {'hardwareAdmin': True}}, None)), \
                    patch.object(app.uploader, '_get_graph_token', return_value='fake-token'), \
                    patch('hardware_directory.requests.get', return_value=Mock(json=lambda: {'value': []})), \
                    patch('hardware_directory.requests.post', return_value=Mock(status_code=code)) as post:
                response = self.call(invite=True)
                data = json.loads(response.get_body())
                self.assertEqual(data['status'], 'pending' if code == 201 else 'missing')
                self.assertEqual(post.call_args.kwargs['json']['inviteRedirectUrl'], 'https://hub.ripconciv.com')
                if code == 403:
                    self.assertEqual(data['error'], INVITE_PERMISSION_ERROR)
                    self.assertEqual(data['adminUrl'], ENTRA_USERS_URL)

    def test_existing_account_is_not_invited_and_invalid_email_never_calls_graph(self):
        import function_app as app
        with patch.object(app, 'require_perms', return_value=({'caps': {'hardwareAdmin': True}}, None)), \
                patch.object(app.uploader, '_get_graph_token', return_value='fake-token') as token, \
                patch('hardware_directory.requests.get', return_value=Mock(json=lambda: {'value': [{'userType': 'Member'}]})), \
                patch('hardware_directory.requests.post') as post:
            self.assertEqual(json.loads(self.call(invite=True).get_body())['status'], 'allowed')
            post.assert_not_called()
            token.reset_mock()
            self.assertEqual(self.call(email='@example.test').status_code, 400)
            token.assert_not_called()
