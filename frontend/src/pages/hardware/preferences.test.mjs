import test from 'node:test';
import assert from 'node:assert/strict';
import { hardwareSettings, hardwareViews } from './preferences.js';

test('Mis tarjetas permanece apagado en configuraciones anteriores y valores inválidos', () => {
  for (const value of [null, {}, { features: null }, { features: [] }, { features: {} },
    ...[false, 'true', 'false', 1, 0, null].map(personalCards => ({ features: { personalCards } }))]) {
    assert.deepEqual(hardwareSettings(value).features, { personalCards: false });
  }
});

test('solo true activa Mis tarjetas y se normalizan las claves sin modificar la entrada', () => {
  const source = { features: { personalCards: true, unknown: true } };
  const settings = hardwareSettings(source);
  assert.deepEqual(settings.features, { personalCards: true });
  settings.features.personalCards = false;
  assert.equal(source.features.personalCards, true);
  assert.deepEqual(hardwareSettings({ features: { personalCards: false } }).features, { personalCards: false });
});

test('apagar Mis tarjetas conserva todas las vistas personales guardadas', () => {
  const saved = { views: [{ id: 'uno', name: 'Mi vista', measure: 'equipment', dimension: 'type' }] };
  assert.equal(hardwareSettings(null).features.personalCards, false);
  assert.deepEqual(hardwareViews(saved), saved.views);
});
