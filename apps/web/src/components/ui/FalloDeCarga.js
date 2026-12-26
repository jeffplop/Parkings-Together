import ui from './ui.module.css';

/** Cuando no se pudo leer algo. Nunca se muestra "no hay nada" si en realidad falló. */
export default function FalloDeCarga({ texto = 'No pudimos cargar esta información.', onReintentar }) {
  return (
    <div className={ui.fallo} role="alert">
      <i className="fa-solid fa-plug-circle-exclamation" aria-hidden="true"></i>
      <p>{texto}</p>
      <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={onReintentar}>
        <i className="fa-solid fa-rotate-right" aria-hidden="true"></i> Reintentar
      </button>
    </div>
  );
}
