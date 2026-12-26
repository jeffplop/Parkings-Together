import s from './ui.module.css';

/** Control deslizante que muestra su valor. `texto` es el valor en palabras: "$1.500". */
export default function Deslizador({ etiqueta, valor, texto, onCambio, ...limites }) {
  return (
    <label className={s.deslizador}>
      <span>{etiqueta} <output>{texto}</output></span>
      <input type="range" value={valor} aria-valuetext={texto} onChange={(e) => onCambio(Number(e.target.value))} {...limites} />
    </label>
  );
}
