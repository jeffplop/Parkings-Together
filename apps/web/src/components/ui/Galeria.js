'use client';
import { useState } from 'react';
import Dialogo from './Dialogo';
import Foto from './Foto';
import s from './Galeria.module.css';

/** Fotos a pantalla completa. Se avanza con los botones o con las flechas del teclado. */
export function Visor({ fotos, inicial = 0, titulo, onCerrar }) {
  const [actual, setActual] = useState(inicial);
  const mover = (delta) => setActual((i) => (i + delta + fotos.length) % fotos.length);
  const varias = fotos.length > 1;

  return (
    <Dialogo titulo={titulo} onCerrar={onCerrar} forma="galeria">
      <div
        className={s.visor}
        onKeyDown={(e) => {
          if (varias && e.key === 'ArrowLeft') mover(-1);
          if (varias && e.key === 'ArrowRight') mover(1);
        }}
      >
        <Foto src={fotos[actual]} alt={`${titulo}, foto ${actual + 1} de ${fotos.length}`} className={s.grande} respaldo={<p className={s.rota}>Esta foto ya no está disponible.</p>} />
        {varias && (
          <div className={s.controles}>
            <button type="button" onClick={() => mover(-1)} aria-label="Foto anterior"><i className="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
            <span aria-live="polite">{actual + 1} de {fotos.length}</span>
            <button type="button" onClick={() => mover(1)} aria-label="Foto siguiente"><i className="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
          </div>
        )}
      </div>
    </Dialogo>
  );
}

/**
 * Miniaturas que se abren en grande.
 * @param {'tira'|'cuadricula'} forma
 * @param {Function} [accion]  Contenido extra sobre cada foto, por ejemplo un botón para quitarla.
 */
export default function Galeria({ fotos, titulo, forma = 'tira', accion }) {
  const [abierta, setAbierta] = useState(null);
  if (!fotos?.length) return null;
  return (
    <>
      <ul className={s[forma]}>
        {fotos.map((url, i) => (
          <li key={url}>
            <button type="button" className={s.miniatura} onClick={() => setAbierta(i)} aria-label={`Ampliar foto ${i + 1} de ${titulo}`}>
              <Foto src={url} alt="" width="320" height="240" respaldo={<span className={s.rota}>Sin imagen</span>} />
            </button>
            {accion?.(url)}
          </li>
        ))}
      </ul>
      {abierta !== null && <Visor fotos={fotos} inicial={abierta} titulo={titulo} onCerrar={() => setAbierta(null)} />}
    </>
  );
}
