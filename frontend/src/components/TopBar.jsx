// src/components/TopBar.jsx
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMsal } from '@azure/msal-react'
import { requestLogout } from '../authConfig'

function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

export default function TopBar({ onMenuClick, title, settings, mayLeave = () => true }) {
  const { accounts } = useMsal()
  const user = accounts[0]
  const initials = user?.name?.split(' ').map(n => n[0]).slice(0,2).join('') || 'U'
  const [theme, setTheme] = useState(currentTheme)

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.setAttribute('data-theme', next)
    try { localStorage.setItem('ripcon-theme', next) } catch { /* almacenamiento bloqueado: solo esta sesión */ }
    setTheme(next)
  }

  return (
    <header className="topbar">
      {title === 'Hardware' && <Link className="hx-hub-back" to="/"
        onClick={event => { if (!event.defaultPrevented && !mayLeave()) event.preventDefault() }}>‹ Volver al Hub</Link>}
      {title ? <div className="topbar-module"><img className="only-light" src="/brands/ripconciv/centrada-positivo-azul.png" alt="RIPCONCIV" /><img className="only-dark" src="/brands/ripconciv/centrada-blanco.png" alt="RIPCONCIV" /><span>{title}</span></div> : <button
        type="button"
        className="topbar-menu-btn"
        onClick={onMenuClick}
        aria-label="Abrir menú de secciones"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>}
      <div className="topbar-sep" />
      <div className="topbar-user">
        {title !== 'Hardware' && <Link className="btn btn-ghost" to="/" onClick={event => { if (!event.defaultPrevented && !mayLeave()) event.preventDefault() }}>Módulos</Link>}
        {settings && <Link
          className={`icon-btn${settings.active ? ' icon-btn-active' : ''}`}
          to={settings.href}
          onClick={event => { if (!event.defaultPrevented && !mayLeave()) event.preventDefault() }}
          aria-label={title === 'Hardware' ? 'Configuración' : settings.active ? 'Volver al tablero' : 'Configuración'}
          aria-current={settings.active ? 'page' : undefined}
          title={title === 'Hardware' ? 'Configuración' : settings.active ? 'Volver al tablero' : 'Configuración'}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </Link>}
        {!title && <button
          type="button"
          className="icon-btn"
          onClick={() => window.dispatchEvent(new Event('ripcon:cmdk'))}
          aria-label="Buscar (Ctrl+K)"
          title="Buscar (Ctrl+K)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M16 16l4.5 4.5" />
          </svg>
        </button>}
        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
        >
          {theme === 'dark' ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
            </svg>
          )}
        </button>
        <span>{user?.username || user?.name}</span>
        <div className="topbar-avatar">{initials}</div>
        <button className="btn-logout" onClick={() => { if (mayLeave()) requestLogout() }}>
          Salir
        </button>
      </div>
    </header>
  )
}
