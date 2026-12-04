// Ayuda «?» uniforme: círculo pequeño que no hereda el tamaño del título y
// muestra la explicación al pasar el mouse o al enfocarlo con el teclado.
export default function Help({ text, asButton = false }) {
  if (asButton) return <button type="button" className="help-dot hx-help" aria-label={`Ayuda: ${text}`} title={text}
    onKeyDown={event => { if (event.key === 'Escape') event.currentTarget.blur(); }}>
    ?<span className="hx-help-text" aria-hidden="true">{text}</span>
  </button>;
  return <span className="help-dot" tabIndex={0} role="img" aria-label={text} title={text}>?</span>
}
