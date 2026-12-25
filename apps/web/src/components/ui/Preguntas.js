import s from './ui.module.css';

/** Preguntas frecuentes: [{ q, a }]. */
export default function Preguntas({ preguntas }) {
  return preguntas.map(({ q, a }) => (
    <details key={q} className={s.pregunta}>
      <summary>{q}</summary>
      <p>{a}</p>
    </details>
  ));
}
