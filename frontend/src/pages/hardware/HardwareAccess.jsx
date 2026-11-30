import { useEffect, useState } from 'react';
import SearchSelect from '../../components/SearchSelect';
import { api } from '../../utils/api';

// Mismas pestañas que acepta el backend (hardware_access.TABS). «Cierre mensual» queda solo para TI.
export const SCOPE_TABS = [
  ['resumen', 'Resumen'], ['estado', 'Estado de equipos'], ['compras', 'Compras'], ['bajas', 'Bajas y vida útil'],
  ['seguros', 'Seguros y garantías'], ['personas', 'Personas'], ['licencias', 'Licencias'], ['proyectos', 'Proyectos'],
  ['calidad', 'Calidad de datos'], ['explorar', 'Explorar'],
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN = /^@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const validMatch = value => EMAIL.test(value) || DOMAIN.test(value);

// Proyectos de RIP_TIC (código de la asignación o del último custodio) con su cantidad de equipos.
export function projectOptions(items) {
  const projects = new Map();
  const add = (code, name) => {
    code = String(code || '').trim();
    if (!code) return;
    const row = projects.get(code) || { value: code, name: '', count: 0 };
    row.name ||= String(name || '').trim();
    row.count++;
    projects.set(code, row);
  };
  for (const item of items) {
    const rip = String(item.ripProject || '').trim();
    if (rip) add(rip.split(' ')[0], rip.split(' ').slice(1).join(' '));
    else add(item.lastProjectCode, item.lastProjectName);
  }
  return [...projects.values()].sort((a, b) => b.count - a.count)
    .map(row => ({ value: row.value, label: `${row.value} ${row.name} (${row.count})`.replace(/\s+/g, ' ') }));
}

export default function HardwareAccess({ groups, items }) {
  const [access, setAccess] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let live = true;
    api.getHardwareAccess().then(data => { if (live) { setAccess(data); setSaved(data); } })
      .catch(failure => live && setError(failure.message));
    return () => { live = false; };
  }, []);
  if (!access) return <section className="hw-config-panel" aria-labelledby="hardware-access-title">
    <h2 id="hardware-access-title">Accesos por empresa o proyecto</h2>
    {error ? <p role="alert">{error}</p> : <p role="status">Cargando…</p>}
  </section>;

  const companies = groups.map(group => ({ value: group.ruc, label: group.shortName }));
  const projects = projectOptions(items);
  const rules = access.rules;
  const setRule = (index, patch) => setAccess({ ...access, rules: rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule) });
  const problems = rules.flatMap((rule, index) => [
    !validMatch(rule.match) && `Regla ${index + 1}: escribe un correo o un dominio que empiece con @`,
    !rule.companies.length && !rule.projects.length && `Regla ${index + 1}: elige al menos una empresa o un proyecto`,
    rules.findIndex(other => other.match === rule.match) !== index && `Regla ${index + 1}: está repetida`,
  ].filter(Boolean));
  const save = async () => {
    setSaving(true); setError(''); setNotice('');
    try {
      const result = await api.saveHardwareAccess(access);
      setAccess(result); setSaved(result);
      setNotice('Guardado. Cada persona lo verá al volver a entrar al hub.');
    } catch (failure) { setError(failure.message); }
    finally { setSaving(false); }
  };

  return <section className="hw-config-panel" aria-labelledby="hardware-access-title">
    <h2 id="hardware-access-title">Accesos por empresa o proyecto</h2>
    <p>Quien coincida con una regla entra solo a Hardware y ve únicamente los equipos de esas empresas o proyectos. El correo exacto gana sobre el dominio. Administración y Equipo TI siempre ven todo. Si el usuario tiene una sola empresa, entra directo a ella.</p>
    <p className="hw-company-help">Correos de otro dominio (por ejemplo @cfmq.com) deben estar invitados como usuarios invitados en Entra ID de RIPCONCIV para poder iniciar sesión.</p>
    <div className="hw-access-rules">
      {rules.map((rule, index) => <fieldset key={index} className="hw-access-rule">
        <legend>Regla {index + 1}</legend>
        <label>Correo o dominio
          <input value={rule.match} placeholder="tecnologia@cfmq.com o @cfmq.com" disabled={saving}
            onChange={event => setRule(index, { match: event.target.value.trim().toLowerCase() })} />
        </label>
        <label>Nombre de referencia
          <input value={rule.label} maxLength={80} placeholder="TI de CFMQ" disabled={saving}
            onChange={event => setRule(index, { label: event.target.value })} />
        </label>
        <label>Empresas
          <SearchSelect multiple aria-label={`Empresas de la regla ${index + 1}`} value={rule.companies} disabled={saving}
            options={companies} onChange={value => setRule(index, { companies: value })} />
        </label>
        <label>Proyectos
          <SearchSelect multiple aria-label={`Proyectos de la regla ${index + 1}`} value={rule.projects} disabled={saving}
            options={projects} onChange={value => setRule(index, { projects: value })} />
        </label>
        <button type="button" className="btn" disabled={saving}
          onClick={() => setAccess({ ...access, rules: rules.filter((_, i) => i !== index) })}>Quitar regla</button>
      </fieldset>)}
      {!rules.length && <p>Aún no hay accesos por empresa o proyecto.</p>}
    </div>
    <button type="button" className="btn" disabled={saving || rules.length >= 500}
      onClick={() => setAccess({ ...access, rules: [...rules, { match: '', label: '', companies: [], projects: [] }] })}>Agregar regla</button>
    <fieldset className="hw-access-tabs">
      <legend>Pestañas que ven estos accesos</legend>
      {SCOPE_TABS.map(([key, label]) => <label key={key}>
        <input type="checkbox" checked={access.tabs.includes(key)} disabled={saving}
          onChange={() => setAccess({ ...access, tabs: access.tabs.includes(key) ? access.tabs.filter(t => t !== key) : [...access.tabs, key] })} />
        {label}
      </label>)}
    </fieldset>
    {problems.map(problem => <p key={problem} role="alert">{problem}</p>)}
    {!access.tabs.length && <p role="alert">Elige al menos una pestaña.</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="hw-toolbar">
      <button type="button" className="btn" disabled={saving || problems.length > 0 || !access.tabs.length} onClick={save}>
        {saving ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="btn" disabled={saving} onClick={() => setAccess(saved)}>Descartar cambios</button>
    </div>
  </section>;
}
