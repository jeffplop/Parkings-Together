import s from './mensaje.module.css';

/** Página que solo comunica algo: 404, errores, espera. `children` son los botones. */
export default function MensajePagina({ icono, titulo, texto, children }) {
  return (
    <div className={s.mensaje}>
      <i className={`fa-solid ${icono}`} aria-hidden="true"></i>
      <h1>{titulo}</h1>
      <p>{texto}</p>
      {children && <div className={s.acciones}>{children}</div>}
    </div>
  );
}
