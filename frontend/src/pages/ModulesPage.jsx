import { useEffect } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useMsal } from '@azure/msal-react'
import { useAuthz } from '../utils/authz'
import { requestLogout } from '../authConfig'
import { availableModules } from '../config/hubModules'
import { useHelpdeskAccess } from '../utils/helpdeskAccess'
import './ModulesPage.css'

export default function ModulesPage() {
  const { accounts, instance } = useMsal()
  const { me, loading, refresh } = useAuthz()
  // Same opt-in preview as RequireAuth; eliminated from production builds.
  const preview = import.meta.env.DEV && localStorage.getItem('ripcon-dev-preview') === '1' ? { username: me?.email || 'preview@ripconciv.com', name: 'Vista de desarrollo' } : null
  const account = instance.getActiveAccount() || accounts[0] || preview
  const settings = window.__APP_CONFIG__?.hubModules || {}
  const { module: helpdesk, pending: helpdeskPending } = useHelpdeskAccess(instance, account, me, settings)
  const hardwareOnly = Boolean(me?.hardwareScope) && !(me.sections === '*' || me.sections?.length)
  const modules = [...availableModules(account, me, settings), ...(helpdesk && !hardwareOnly ? [helpdesk] : [])]
  useEffect(() => { document.title = 'RIPCONCIV · Hub corporativo' }, [])
  // Solo Hardware (acceso por empresa o proyecto): entra directo, sin pasar por la portada.
  if (!loading && hardwareOnly && modules.length === 1) return <Navigate to="/hardware" replace />
  return <div className="hub-selector">
    <a className="hub-skip" href="#hub-modules">Ir a los módulos</a>
    <header className="hub-header"><div className="hub-brand"><img className="only-light" src="/brands/ripconciv/centrada-positivo-azul.png" alt="RIPCONCIV" /><img className="only-dark" src="/brands/ripconciv/centrada-blanco.png" alt="RIPCONCIV" /><span>Hub corporativo</span></div><div className="hub-account"><span>{account?.name || account?.username}</span><button className="btn btn-ghost" onClick={requestLogout}>Cerrar sesión</button></div></header>
    <main id="hub-modules" className="hub-main" tabIndex={-1}><div className="hub-intro"><span className="hub-eyebrow">TU ESPACIO DE TRABAJO</span><h1>¿A qué módulo deseas ingresar?</h1><p>Elige una herramienta para continuar con tu cuenta corporativa.</p></div>
      {loading || helpdeskPending ? <div className="hub-message" role="status">Verificando tus accesos…</div> : me?.degraded ? <div className="hub-message" role="alert"><h2>No pudimos verificar tus accesos</h2><p>Intenta nuevamente para cargar tus módulos.</p><button className="btn btn-ghost" onClick={refresh}>Reintentar</button></div> : modules.length ? <div className="hub-grid">{modules.map(module => { const insurance = module.id === 'insurance'; const helpdesk = module.id === 'helpdesk'; const treasury = module.id === 'treasury'; const hardware = module.id === 'hardware'; const content = <><div className="hub-module-heading"><span className="hub-module-icon" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{hardware ? <><rect x="4" y="5" width="24" height="16" rx="2.5"/><path d="M16 21v6M10 27h12"/></> : treasury ? <><path d="m4 11 12-7 12 7z"/><path d="M6 14v11m7-11v11m6-11v11m7-11v11M4 28h24"/></> : helpdesk ? <><path d="M5 10h22v5a3 3 0 0 0 0 6v5H5v-5a3 3 0 0 0 0-6z"/><path d="M20 10v3m0 4v3m0 3v3"/></> : insurance ? <><path d="M16 3.5 26 7v8c0 6.5-4.5 11-10 13.5C10.5 26 6 21.5 6 15V7z"/><path d="m11.5 15.5 3 3 6-6"/></> : <><rect x="4" y="6" width="24" height="20" rx="4"/><path d="m13 11 8 5-8 5z"/></>}</svg></span><h2>{module.title}</h2></div><p>{module.description}</p><span className="hub-module-action">Ingresar <span aria-hidden="true">→</span></span></>; return module.external ? <a key={module.id} className="hub-module" href={module.href}>{content}</a> : <Link key={module.id} className="hub-module" to={module.href}>{content}</Link> })}</div> : <div className="hub-message"><h2>No tienes módulos habilitados</h2><p>Solicita al administrador del Hub que revise los permisos de tu cuenta.</p></div>}
      <p className="hub-footnote">Cada módulo muestra la información autorizada para tu cuenta.</p>
    </main>
  </div>
}
