"""Acceso a Hardware por empresa o proyecto: reglas, permisos y recorte de la foto."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hardware_access import DEFAULT_TABS, rule_for, scope_for, scope_snapshot, validate_access

RIPCON = '1791344154001'
SETTINGS = {'groupCompanies': [{'ruc': RIPCON, 'shortName': 'RIPCONCIV'}],
            'invoiceCompanies': [{'invoice': 'F-1', 'ruc': RIPCON}]}
SNAPSHOT = {
    'generatedAt': '2026-11-30T00:00:00Z',
    'items': [
        {'id': 1, 'companies': ['CFMQ'], 'companySource': 'Consorcio (proyecto)', 'cedula': '01',
         'ripProject': '45001 CENTRAL - CONSORCIO FERROVIARIO METRO DE QUITO', 'invoice': 'F-9'},
        {'id': 2, 'companies': ['RIPCONCIV CIA. LTDA'], 'companyRucs': RIPCON, 'companySource': 'RIP_TIC', 'cedula': '02',
         'ripProject': '43011 QUINTO PUENTE - TRAMO 1A'},
        # Deducida como CFMQ, pero la factura es de RIPCONCIV: manda la factura.
        {'id': 3, 'companies': ['CFMQ'], 'companySource': 'Consorcio (proyecto)', 'cedula': '', 'invoice': 'F-1',
         'lastProjectCode': '45001'},
    ],
    'disposals': [{'itemId': 1}, {'itemId': 2}],
    'disposalRequests': [{'itemId': 3}],
    'coverage': {'people': [{'cedula': '01'}, {'cedula': '02'}, {'cedula': '99', 'company': 'CFMQ'}], 'byArea': [{'x': 1}]},
    'licenses': {'accounts': [{'account': 'x@ripconciv.com'}]}, 'costCenters': {'people': [1]},
    'quality': {'withoutPurchaseDate': [1, 2], 'unmatchedProjects': [{'project': 'x'}]},
    'kpis': {'secreto': 1},
}


class RulesTest(unittest.TestCase):
    def test_valida_correo_dominio_y_pestanas(self):
        data = validate_access({'rules': [
            {'match': ' Tecnologia@CFMQ.com ', 'companies': ['consorcio:CFMQ']},
            {'match': '@consorciosrt.com', 'projects': ['43011'], 'label': 'Quinto Puente'}]})
        self.assertEqual(data['rules'][0]['match'], 'tecnologia@cfmq.com')
        self.assertEqual(data['tabs'], DEFAULT_TABS)
        for bad in ({'match': 'cfmq.com', 'companies': ['consorcio:CFMQ']}, {'match': '@cfmq.com'},
                    {'match': '@cfmq.com', 'companies': ['2']}):
            with self.assertRaises(ValueError):
                validate_access({'rules': [bad]})
        with self.assertRaises(ValueError):
            validate_access({'rules': [], 'tabs': ['cierre']})

    def test_correo_exacto_gana_al_dominio(self):
        access = validate_access({'rules': [
            {'match': '@cfmq.com', 'companies': ['consorcio:CFMQ']},
            {'match': 'jefe@cfmq.com', 'projects': ['45001']}]})
        self.assertEqual(rule_for('JEFE@cfmq.com', access)['projects'], ['45001'])
        self.assertEqual(rule_for('otro@cfmq.com', access)['companies'], ['consorcio:CFMQ'])
        self.assertIsNone(rule_for('alguien@ripconciv.com', access))
        self.assertEqual(scope_for('otro@cfmq.com', access)['tabs'], DEFAULT_TABS)


class ScopeTest(unittest.TestCase):
    def test_por_empresa_respeta_la_factura_y_no_filtra_datos_globales(self):
        result = scope_snapshot(SNAPSHOT, {'companies': ['consorcio:CFMQ'], 'projects': []}, SETTINGS)
        self.assertEqual([i['id'] for i in result['items']], [1])
        self.assertEqual(result['disposals'], [{'itemId': 1}])
        self.assertEqual(result['disposalRequests'], [])
        self.assertEqual([p['cedula'] for p in result['coverage']['people']], ['01', '99'])
        self.assertEqual(result['licenses'], {})
        self.assertEqual(result['costCenters'], {})
        self.assertNotIn('kpis', result)
        self.assertEqual(result['quality']['withoutPurchaseDate'], [1])

    def test_por_empresa_del_grupo_con_ruc_y_factura(self):
        result = scope_snapshot(SNAPSHOT, {'companies': [RIPCON], 'projects': []}, SETTINGS)
        self.assertEqual([i['id'] for i in result['items']], [2, 3])

    def test_por_proyecto(self):
        result = scope_snapshot(SNAPSHOT, {'companies': [], 'projects': ['45001']}, SETTINGS)
        self.assertEqual([i['id'] for i in result['items']], [1, 3])


class PermsTest(unittest.TestCase):
    def setUp(self):
        import function_app as app
        self.app = app
        self.access = validate_access({'rules': [{'match': '@cfmq.com', 'companies': ['consorcio:CFMQ']}]})

    def perms(self, email, cfg=None):
        with patch.object(self.app, 'load_access_config', return_value=cfg), \
                patch.object(self.app, 'load_hardware_access', return_value=self.access):
            return self.app.effective_perms({'email': email, 'name': ''})

    def test_usuario_externo_solo_hardware_de_su_empresa(self):
        perms = self.perms('tecnologia@cfmq.com', {'restricted': True, 'users': []})
        self.assertTrue(perms['allowed'])
        self.assertTrue(perms['caps']['hardware'])
        self.assertFalse(perms['caps']['upload'])
        self.assertEqual(perms['sections'], [])
        self.assertEqual(perms['hardwareScope']['companies'], ['consorcio:CFMQ'])

    def test_quien_administra_conserva_la_vista_completa(self):
        cfg = {'restricted': True, 'users': [{'email': 'jefe@cfmq.com', 'role': 'viewer', 'caps': {'hardware': True, 'hardwareAdmin': True}}]}
        self.assertIsNone(self.perms('jefe@cfmq.com', cfg)['hardwareScope'])


class SettingsGuardTest(unittest.TestCase):
    def test_guardar_configuracion_exige_administrar_hardware(self):
        import json
        import azure.functions as func
        import function_app as app
        request = func.HttpRequest(method='POST', url='http://local/api/hardware/settings',
                                   body=json.dumps({'excludedPositions': []}).encode())
        with patch.object(app, 'require_perms', return_value=({'caps': {'hardware': True}}, None)),                 patch.object(app, 'update_json_blob') as write:
            result = app.hardware_settings.build().get_user_function()(request)
        self.assertEqual(result.status_code, 403)
        write.assert_not_called()

    def test_acceso_por_empresa_no_actualiza_ni_lee_archivos(self):
        import azure.functions as func
        import function_app as app
        scoped = ({'caps': {'hardware': True}, 'hardwareScope': {'companies': ['consorcio:CFMQ']}}, None)
        request = func.HttpRequest(method='POST', url='http://local/api/hardware/refresh', body=b'')
        with patch.object(app, 'require_perms', return_value=scoped), patch.object(app, '_hardware_refresh') as refresh:
            self.assertEqual(app.hardware_refresh.build().get_user_function()(request).status_code, 403)
        refresh.assert_not_called()
        with patch.object(app, 'require_perms', return_value=scoped):
            _, denied = app.require_blob_access(None, f'{app.CONFIG_PREFIX}/hardware/snapshot.json')
        self.assertEqual(denied.status_code, 403)


if __name__ == '__main__':
    unittest.main()
