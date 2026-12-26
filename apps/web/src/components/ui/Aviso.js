import ui from './ui.module.css';

const ICONOS = {
  error: 'fa-circle-exclamation',
  atencion: 'fa-triangle-exclamation',
  info: 'fa-circle-info',
  exito: 'fa-circle-check',
};

/** Mensaje dentro de la página. Los errores se anuncian al lector de pantalla. */
export default function Aviso({ tipo = 'info', children, className = '' }) {
  return (
    <div className={`${ui.aviso} ${ui[tipo]} ${className}`} role={tipo === 'error' ? 'alert' : undefined}>
      <i className={`fa-solid ${ICONOS[tipo]}`} aria-hidden="true"></i>
      <div>{children}</div>
    </div>
  );
}
