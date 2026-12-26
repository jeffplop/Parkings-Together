import { CONTACTO, NOMBRE, RESPONSABLE } from '../../lib/sitio';
import s from './legal.module.css';

export const Correo = () => <a href={`mailto:${CONTACTO}`}>{CONTACTO}</a>;

/** Quién está detrás del sitio, con lo que esté completo en src/lib/sitio.js. */
export function Responsable() {
  const { nombre, rut, domicilio } = RESPONSABLE;
  return (
    <p>
      {nombre && `${NOMBRE} es operado por ${[nombre, rut && `RUT ${rut}`, domicilio].filter(Boolean).join(', ')}. `}
      Puedes escribirnos a <Correo />.
    </p>
  );
}

/**
 * Página legal con resumen, índice y secciones.
 * @param {[string, string, React.ReactNode][]} secciones  Identificador, título y contenido.
 */
export default function Documento({ titulo, bajada, enCorto, secciones }) {
  return (
    <article className={s.documento}>
      <header>
        <h1>{titulo}</h1>
        <p>{bajada}</p>
        <p className={s.fecha}>Vigente desde el <time dateTime="2026-12-25">25 de diciembre de 2026</time></p>
      </header>
      <nav aria-label="En esta página">
        <ul>
          {secciones.map(([id, nombre]) => <li key={id}><a href={`#${id}`}>{nombre}</a></li>)}
        </ul>
      </nav>
      <div className={s.cuerpo}>
        <section className={s.corto} aria-labelledby="en-corto">
          <h2 id="en-corto">En corto</h2>
          <ul>{enCorto.map((texto) => <li key={texto}>{texto}</li>)}</ul>
        </section>
        {secciones.map(([id, nombre, contenido]) => (
          <section key={id} id={id}>
            <h2>{nombre}</h2>
            {contenido}
          </section>
        ))}
      </div>
    </article>
  );
}
