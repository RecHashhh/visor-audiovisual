import { useEffect, useState } from 'react';
import SearchSelect from '../../components/SearchSelect';
import { api } from '../../utils/api';
import { ConfigPanel, ConfigSkeleton, keyedAccess, useDraft, withoutKeys } from './configKit';
import { invoiceAdjustedItems, companyMatch, companyRecords } from './companies.mjs';

// Mismas pestañas que acepta el backend (hardware_access.TABS). «Cierre mensual» queda solo para TI.
export const SCOPE_TABS = [
  ['resumen', 'Resumen'], ['estado', 'Estado de equipos'], ['compras', 'Compras'], ['bajas', 'Bajas y vida útil'],
  ['seguros', 'Seguros y garantías'], ['personas', 'Personas'], ['licencias', 'Licencias'], ['proyectos', 'Proyectos'],
  ['calidad', 'Calidad de datos'], ['explorar', 'Explorar'],
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN = /^@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const EMPTY = { rules: [], tabs: ['resumen', 'estado', 'compras', 'bajas', 'proyectos'] };

function AccountStatus({ email, children, disabled }) {
  const [status, setStatus] = useState(null);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setStatus(null); setFailure('');
    if (!EMAIL.test(email)) return undefined;
    const timer = setTimeout(() => {
      api.getHardwareAccessStatus(email).then(data => { if (live) setStatus(data); })
        .catch(error => { if (live) setFailure(error.message); });
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [email, attempt]);
  return <>
    <td data-label="Cuenta en Entra"><div className="hwc-fix-account" role="status">
      {EMAIL.test(email) ? <span className={`hx-pill ${failure || status?.status === 'missing' || status?.status === 'pending' ? 'hx-pill-warn' : status?.status === 'allowed' ? 'hx-pill-ok' : status?.status === 'disabled' ? 'hx-pill-bad' : ''}`}>{status?.label || (failure ? 'Por revisar' : 'Consultando Entra…')}</span> : <span className="hwc-muted">{email.startsWith('@') ? 'Por dominio' : '—'}</span>}
      {failure && <small className="hwc-field-error" role="alert">{failure}</small>}
      {status?.error && <small className="hwc-field-error">{status.error}</small>}
      {status?.adminUrl && <a href={status.adminUrl} target="_blank" rel="noreferrer">Abrir Entra</a>}
    </div></td>
    <td className="hwc-actions" data-label="Acciones"><div className="hx-row-actions">
    {failure && <button type="button" className="btn btn-ghost" disabled={disabled || busy} onClick={() => setAttempt(attempt + 1)}>Reintentar</button>}
    {status?.status === 'missing' && <button type="button" className="btn btn-ghost" disabled={disabled || busy || Boolean(status.error)}
      onClick={async () => {
        setBusy(true); setFailure('');
        try { setStatus(await api.inviteHardwareAccess(email)); }
        catch (error) { setFailure(error.message); }
        finally { setBusy(false); }
      }}>{busy ? 'Invitando…' : 'Invitar'}</button>}
    {children}
    </div></td>
  </>;
}

const itemProjects = item => {
  const rip = String(item.ripProject || '').trim();
  return new Set([String(item.lastProjectCode || '').trim(), rip ? rip.split(' ')[0] : ''].filter(Boolean));
};

// Proyectos de RIP_TIC (código de la asignación o del último custodio) con su cantidad de equipos.
export function projectOptions(items) {
  const projects = new Map();
  for (const item of items) {
    const rip = String(item.ripProject || '').trim();
    const [code, name] = rip ? [rip.split(' ')[0], rip.split(' ').slice(1).join(' ')] :
      [String(item.lastProjectCode || '').trim(), String(item.lastProjectName || '').trim()];
    if (!code) continue;
    const row = projects.get(code) || { value: code, name: '', count: 0 };
    row.name ||= name;
    row.count++;
    projects.set(code, row);
  }
  return [...projects.values()].sort((a, b) => b.count - a.count)
    .map(row => ({ value: row.value, label: `${row.value} ${row.name}`.trim(), count: row.count }));
}

/** Equipos que verá la regla, con la misma prioridad de empresa que usa el servidor. */
export function rulePreview(rule, items, groups) {
  const companies = new Set(rule.companies), projects = new Set(rule.projects);
  return items.filter(item => companyRecords(item).some(record => companies.has(companyMatch(record, groups)?.ruc)) ||
    [...itemProjects(item)].some(code => projects.has(code)));
}

function ruleProblems(rule, rules, index) {
  return {
    match: !rule.match ? 'Escribe un correo o un dominio' :
      !(EMAIL.test(rule.match) || DOMAIN.test(rule.match)) ? 'Debe ser un correo o un dominio que empiece con @' :
        rules.findIndex(other => other.match === rule.match) !== index ? 'Ya hay otra regla con este correo o dominio' : '',
    scope: rule.companies.length || rule.projects.length ? '' : 'Elige al menos una empresa o un proyecto',
  };
}

export default function HardwareAccess({ access, error, groups, items, invoiceCompanies, saving: savingSettings, onDirtyChange, onSaved }) {
  const [draft, setDraft, dirty, discard] = useDraft(access || EMPTY, onDirtyChange, keyedAccess);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const [notice, setNotice] = useState('');
  if (!access) return error ? <ConfigPanel id="accesos" title="Accesos por empresa o proyecto"
    description="No se pudieron cargar los accesos.">
    <p role="alert">{error}. Recarga para reintentar.</p>
  </ConfigPanel> : <ConfigSkeleton rows={3} />;

  const resolved = invoiceAdjustedItems(items, invoiceCompanies, groups);
  const companies = groups.map(group => ({ value: group.ruc, label: group.shortName }));
  const projects = projectOptions(items);
  const { rules, tabs } = draft;
  const problems = rules.map((rule, index) => ruleProblems(rule, rules, index));
  const invalid = problems.some(p => p.match || p.scope) || !tabs.length;
  const setRule = (index, patch) => { setNotice(''); setDraft({ ...draft, rules: rules.map((rule, i) => i === index ? { ...rule, ...patch } : rule) }); };
  const visible = rules.map((rule, index) => ({ rule, index })).filter(({ rule }) => !query ||
    `${rule.match} ${rule.label}`.toLowerCase().includes(query.trim().toLowerCase()));
  const domains = rules.filter(rule => rule.match.startsWith('@')).length;

  const save = async () => {
    setSaving(true); setFailure(''); setNotice('');
    try {
      const result = await api.saveHardwareAccess({ ...draft, rules: withoutKeys(draft.rules) });
      onSaved(result);
      setDraft(keyedAccess(result));
      setNotice('Guardado. Cada persona lo verá al volver a entrar al hub.');
    } catch (problem) { setFailure(problem.message); }
    finally { setSaving(false); }
  };

  return <ConfigPanel id="accesos" title="Accesos por empresa o proyecto"
    description="Quien coincida con una regla entra solo a Hardware y ve únicamente los equipos de esas empresas o proyectos. El correo exacto gana sobre el dominio. Administración y Equipo TI siempre ven todo."
    help="Los correos de otro dominio (por ejemplo @cfmquito.com) deben existir en Entra ID de RIPCONCIV, como usuarios o invitados, para poder iniciar sesión."
    stats={[['Reglas', rules.length], ['Por correo', rules.length - domains], ['Por dominio', domains]]}
    toolbar={<>
      <input type="search" className="hwc-search" placeholder="Buscar correo o nombre" aria-label="Buscar regla"
        value={query} onChange={event => setQuery(event.target.value)} />
      <span className="hwc-spacer" />
      <button type="button" className="btn btn-primary" disabled={saving || rules.length >= 500}
        onClick={() => { setQuery(''); setDraft({ ...draft, rules: [{ _key: crypto.randomUUID(), match: '', label: '', companies: [], projects: [] }, ...rules] }); }}>
        Agregar regla
      </button>
    </>}
    dirty={dirty} saving={saving || savingSettings} canSave={!invalid} onSave={save} onDiscard={() => { discard(); setFailure(''); }}
    problem={failure || error || (dirty && invalid ? 'Revisa las reglas marcadas antes de guardar' : '')} notice={notice}>


    {!rules.length ? <div className="hwc-empty">
      <h3>Aún no hay accesos por empresa</h3>
      <p>Agrega una regla con un correo (tecnologia@cfmquito.com) o un dominio completo (@cfmquito.com) y elige qué empresa o proyecto verá. Si tiene una sola empresa, entra directo a ella.</p>
    </div> : <div className="hwc-table-wrap"><table className="hwc-table hx-access-table">
      <thead><tr>{['Correo o dominio', 'Etiqueta', 'Empresas', 'Proyectos', 'Verá', 'Cuenta en Entra', 'Acciones'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>
      {visible.map(({ rule, index }) => {
        const preview = rulePreview(rule, resolved, groups);
        const problem = problems[index];
        return <tr key={rule._key}>
          <td data-label="Correo o dominio">
            <input value={rule.match} placeholder="tecnologia@cfmquito.com" aria-label={`Correo o dominio de la regla ${index + 1}`}
              aria-invalid={Boolean(problem.match) || undefined} disabled={saving}
              aria-describedby={problem.match ? `${rule._key}-match-error` : undefined}
              onChange={event => setRule(index, { match: event.target.value.trim().toLowerCase() })} />
            {problem.match && <small id={`${rule._key}-match-error`} className="hwc-field-error">{problem.match}</small>}
          </td>
          <td data-label="Etiqueta">            <input className="hwc-subtle" value={rule.label} maxLength={80} placeholder="Nombre de referencia"
              aria-label={`Nombre de referencia de la regla ${index + 1}`} disabled={saving}
              onChange={event => setRule(index, { label: event.target.value })} />
          </td>
          <td data-label="Empresas">
            <SearchSelect floating multiple aria-label={`Empresas de la regla ${index + 1}`} value={rule.companies} disabled={saving}
              emptyLabel="Ninguna empresa" aria-invalid={Boolean(problem.scope) || undefined}
              aria-describedby={problem.scope ? `${rule._key}-scope-error` : undefined}
              options={companies} onChange={value => setRule(index, { companies: value })} />
          </td>
          <td data-label="Proyectos">
            <SearchSelect floating multiple aria-label={`Proyectos de la regla ${index + 1}`} value={rule.projects} disabled={saving}
              emptyLabel="Ningún proyecto" aria-invalid={Boolean(problem.scope) || undefined}
              aria-describedby={problem.scope ? `${rule._key}-scope-error` : undefined}
              options={projects} onChange={value => setRule(index, { projects: value })} />
            {problem.scope && <small id={`${rule._key}-scope-error`} className="hwc-field-error">{problem.scope}</small>}
          </td>
          <td data-label="Verá"><div className="hwc-preview">
            <b>{preview.length.toLocaleString('es')}</b>
            <small>{preview.length === 1 ? 'equipo' : 'equipos'}</small>
            <span className="hwc-tag">{rule.match.startsWith('@') ? 'Dominio' : 'Correo'}</span>
          </div></td>
          <AccountStatus key={rule.match} email={rule.match} disabled={saving}>
          <button type="button" className="icon-btn icon-btn-danger" disabled={saving} aria-label={`Quitar la regla ${index + 1}`}
            title="Quitar regla" onClick={() => setDraft({ ...draft, rules: rules.filter((_, i) => i !== index) })}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"><path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
          </button>
          </AccountStatus>
        </tr>;
      })}
      {!visible.length && <tr><td colSpan={7} className="hwc-muted">Ninguna regla coincide con «{query}».</td></tr>}
    </tbody></table></div>}

    <fieldset className="hwc-tabs">
      <legend>Pestañas que ven estos accesos <small>{tabs.length} de {SCOPE_TABS.length}</small></legend>
      <div className="hwc-chips">
        {SCOPE_TABS.map(([key, label]) => <label key={key} className={`hwc-chip${tabs.includes(key) ? ' is-on' : ''}`}>
          <input type="checkbox" checked={tabs.includes(key)} disabled={saving} aria-label={`Pestaña ${label}`}
            aria-invalid={!tabs.length || undefined} aria-describedby={!tabs.length ? 'hx-tabs-error' : undefined}
            onChange={() => setDraft({ ...draft, tabs: tabs.includes(key) ? tabs.filter(t => t !== key) : [...tabs, key] })} />
          {label}
        </label>)}
      </div>
      {!tabs.length && <small id="hx-tabs-error" className="hwc-field-error">Elige al menos una pestaña.</small>}
      <small className="hwc-muted">El cierre mensual nunca se muestra a estos accesos: es de todo RIPCON.</small>
    </fieldset>
  </ConfigPanel>;
}
