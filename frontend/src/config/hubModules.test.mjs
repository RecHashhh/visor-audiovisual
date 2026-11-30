import test from 'node:test'
import assert from 'node:assert/strict'
import { availableModules, insuranceEntry, helpdeskEntry, helpdeskModule, treasuryEntry } from './hubModules.js'
const account = { username: 'jmorales@ripconciv.com' }
const permissions = { allowed: true, sections: '*' }
test('selector: permisos confirmados, revisión limitada y destino seguro', () => {
  assert.deepEqual(availableModules(account, permissions).map(m => m.id), ['audiovisual', 'insurance', 'treasury'])
  assert.deepEqual(availableModules({ username: 'otro@ripconciv.com' }, permissions).map(m => m.id), ['audiovisual', 'insurance', 'treasury'])
  assert.deepEqual(availableModules(account, { ...permissions, degraded: true }), [])
  assert.deepEqual(availableModules(account, { ...permissions, allowed: false }), [])
  assert.deepEqual(availableModules(null, permissions), [])
  assert.deepEqual(availableModules(account, permissions, { insuranceEnabled: false }).map(m => m.id), ['audiovisual', 'treasury'])
  assert.equal(insuranceEntry({ insuranceUrl: 'javascript:alert(1)' }), null)
  assert.equal(insuranceEntry({ insuranceUrl: 'https://user:password@example.com' }), null)
  assert.equal(insuranceEntry({ insuranceUrl: 'https://example.com/?redirect=bad' }), null)
  const william = { username: 'william@ripconciv.com', idTokenClaims: { oid: '46107a85-cfda-45fb-a058-ff32f1d8e9c9' } }
  assert.ok(availableModules(william, permissions).some(m => m.id === 'insurance'))
  assert.equal(insuranceEntry({}, account), 'https://ripconciv-seguros-web-dcajb6cng8fkg3et.eastus-01.azurewebsites.net/api/auth/microsoft/start?login_hint=jmorales%40ripconciv.com&entry=hub')
  assert.equal(insuranceEntry({}, { username: 'invalid' }), 'https://ripconciv-seguros-web-dcajb6cng8fkg3et.eastus-01.azurewebsites.net/api/auth/microsoft/start?entry=hub')
})

test('Hardware: módulo propio solo con la capacidad hardware', () => {
  assert.ok(availableModules(account, { ...permissions, caps: { hardware: true } }).some(m => m.id === 'hardware' && m.href === '/hardware' && !m.external))
  assert.ok(!availableModules(account, { ...permissions, caps: { hardware: false } }).some(m => m.id === 'hardware'))
  assert.deepEqual(availableModules({ username: 'ti@ripconciv.com' }, { allowed: true, sections: [], caps: { hardware: true } }).map(m => m.id), ['hardware', 'insurance', 'treasury'])
})

test('Mesa: origen HTTPS y módulo configurable', () => {
  assert.equal(helpdeskEntry(), 'https://help.ripconciv.com/api/auth/microsoft/start?entry=hub')
  assert.equal(helpdeskModule().id, 'helpdesk')
  assert.equal(helpdeskModule({ helpdeskEnabled: false }), null)
  assert.equal(helpdeskEntry({ helpdeskUrl: 'https://mesa.example/' }), 'https://mesa.example/api/auth/microsoft/start?entry=hub')
  for (const url of ['http://mesa.example', 'javascript:alert(1)', 'https://user:pass@mesa.example', 'https://mesa.example/path', 'https://mesa.example/?next=bad', 'https://mesa.example/#bad', 'invalid']) {
    assert.equal(helpdeskEntry({ helpdeskUrl: url }), null)
    assert.equal(helpdeskModule({ helpdeskUrl: url }), null)
  }
})


test('Tesorería: disponible para cualquier cuenta autorizada del Hub, con destino HTTPS configurable', () => {
  const ordinary = { username: 'persona@ripconciv.com' }
  const modules = availableModules(ordinary, { allowed: true, sections: [] })
  assert.deepEqual(modules.map(m => m.id), ['insurance', 'treasury'])
  assert.equal(modules[1].title, 'Tesorería')
  assert.equal(modules[1].external, true)
  assert.equal(modules[1].href, 'https://appweb-tesoreriaweb-ahend3bzcpecaffv.eastus-01.azurewebsites.net/')
  assert.equal(treasuryEntry({ treasuryUrl: 'https://tesoreria.example' }), 'https://tesoreria.example/')
  assert.deepEqual(availableModules(ordinary, { allowed: true, sections: [] }, { treasuryEnabled: false }).map(m => m.id), ['insurance'])
  for (const treasuryUrl of ['http://example.com', 'javascript:alert(1)', 'https://user:password@example.com', 'https://example.com/path', 'https://example.com/?next=bad', 'https://example.com/#bad', 'invalid']) {
    assert.equal(treasuryEntry({ treasuryUrl }), null)
    assert.deepEqual(availableModules(ordinary, { allowed: true, sections: [] }, { treasuryUrl }).map(m => m.id), ['insurance'])
  }
})
test('acceso a Hardware por empresa sin otros permisos: solo Hardware', () => {
  const scoped = { allowed: true, sections: [], caps: { hardware: true }, hardwareScope: { companies: ['consorcio:CFMQ'], projects: [] } }
  assert.deepEqual(availableModules({ username: 'tecnologia@cfmq.com' }, scoped).map(m => m.id), ['hardware'])
  // Si Accesos también le dio audiovisual, conserva el resto de módulos.
  assert.deepEqual(availableModules(account, { ...scoped, sections: ['marcas', 'eventos'] }).map(m => m.id), ['audiovisual', 'hardware', 'insurance', 'treasury'])
})
