import { useId } from 'react';
import ui from './ui.module.css';

/**
 * Campo de formulario con su etiqueta, ayuda y error, enlazados para los lectores de
 * pantalla. Con `children` se dibuja otro control: recibe las propiedades ya armadas.
 */
export default function Campo({ etiqueta, ayuda, error, children, ...resto }) {
  const id = useId();
  const nota = error || ayuda;
  const control = {
    id,
    className: ui.campo,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': nota ? `${id}-nota` : undefined,
    ...resto,
  };
  return (
    <div>
      <label className={ui.etiqueta} htmlFor={id}>{etiqueta}</label>
      {children ? children(control) : <input {...control} />}
      {nota && <p id={`${id}-nota`} className={error ? ui.errorDeCampo : ui.ayuda}>{nota}</p>}
    </div>
  );
}

/** Lleva el foco al primer campo con error, siguiendo el orden del formulario. */
export function enfocarError(formulario, errores) {
  [...formulario.elements].find((campo) => errores[campo.name])?.focus();
}
