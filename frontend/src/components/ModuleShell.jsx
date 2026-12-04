// Encabezado de los módulos que se abren desde la pantalla de inicio (Hardware): sin el menú de Audiovisual.
import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import TopBar from './TopBar'
import { useAuthz } from '../utils/authz'

export default function ModuleShell({ title }) {
  const { me } = useAuthz()
  const location = useLocation()
  const [configDirty, setConfigDirty] = useState(false)
  const mayLeave = () => !configDirty || window.confirm('Tienes cambios sin guardar. ¿Descartarlos?')
  useEffect(() => {
    if (!configDirty) return undefined
    const guard = event => { if (!window.confirm('Tienes cambios sin guardar. ¿Descartarlos?')) event.preventDefault() }
    const traverse = event => {
      if (event.navigationType === 'traverse' && event.cancelable) guard(event)
    }
    window.addEventListener('ripcon:before-navigate', guard)
    window.navigation?.addEventListener('navigate', traverse)
    return () => {
      window.removeEventListener('ripcon:before-navigate', guard)
      window.navigation?.removeEventListener('navigate', traverse)
    }
  }, [configDirty])
  useEffect(() => { document.title = `${title} · RIPCON Hub` }, [title])
  // Engranaje de Hardware: solo quien lo administra y sin acceso limitado a una empresa.
  const canConfigure = title === 'Hardware' && !me?.hardwareScope &&
    Boolean(me?.caps?.manageAccess || me?.caps?.hardwareAdmin)
  const configuring = new URLSearchParams(location.search).has('config')
  const settings = canConfigure ? { href: configuring ? '/hardware' : '/hardware?config', active: configuring } : null
  return <div className={`shell shell-module${title === 'Hardware' ? ' hx-module' : ''}`}>
    <div className="shell-main">
      <TopBar title={title} settings={settings} mayLeave={mayLeave} />
      <main className="main"><Outlet context={{ setConfigDirty, mayLeave }} /></main>
    </div>
  </div>
}
