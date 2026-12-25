'use client';
import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import s from './Dialogo.module.css';

/**
 * Ventana sobre la página. Usa <dialog>: el navegador deja inactivo lo que queda detrás,
 * mantiene el foco adentro y lo devuelve al botón de origen al cerrar.
 *
 * Los avisos flotantes (toast) quedan debajo de un <dialog>: los errores van adentro,
 * con <Aviso tipo="error">.
 *
 * @param {boolean} bloqueado  No se puede cerrar (hay una operación en curso).
 * @param {*} foco             Al cambiar, el foco vuelve al título: úsalo en diálogos por pasos.
 * @param {'tarjeta'|'galeria'} forma
 */
export default function Dialogo({ titulo, onCerrar, bloqueado = false, foco, forma = 'tarjeta', ancho, pie, children }) {
  const dialogo = useRef(null);
  const encabezado = useRef(null);
  const presionoFondo = useRef(false);
  const id = useId();

  useLayoutEffect(() => {
    const d = dialogo.current;
    d.showModal();
    return () => d.close();
  }, []);

  useEffect(() => {
    encabezado.current?.focus();
  }, [foco]);

  const cerrar = () => {
    if (!bloqueado) onCerrar();
  };

  return (
    <dialog
      ref={dialogo}
      className={`${s.dialogo} ${s[forma]}`}
      style={ancho ? { maxWidth: ancho } : undefined}
      aria-labelledby={id}
      onKeyDown={(e) => {
        // Chrome cierra al segundo Escape aunque se cancele el evento `cancel`.
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        cerrar();
      }}
      onCancel={(e) => {
        if (e.target !== dialogo.current) return; // también lo emite <input type="file">
        e.preventDefault();
        cerrar();
      }}
      onPointerDown={(e) => { presionoFondo.current = e.target === dialogo.current; }}
      onClick={(e) => { if (presionoFondo.current && e.target === dialogo.current) cerrar(); }}
    >
      <div className={s.contenido}>
        <header className={s.cabecera}>
          <h2 id={id} ref={encabezado} tabIndex={-1} className={s.titulo}>{titulo}</h2>
          <button type="button" className={s.cerrar} onClick={cerrar} disabled={bloqueado} aria-label="Cerrar">
            <i className="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </header>
        <div className={s.cuerpo}>{children}</div>
        {pie && <footer className={s.pie}>{pie}</footer>}
      </div>
    </dialog>
  );
}
