import { useState } from 'react';
import { requisitosDeClave } from '../../lib/acceso';
import Campo from '../ui/Campo';
import ui from '../ui/ui.module.css';
import s from './acceso.module.css';

/** Contraseña que se puede mostrar. Con `nueva`, dice qué le falta mientras se escribe. */
export default function CampoClave({ etiqueta = 'Contraseña', nueva = false, error }) {
  const [visible, setVisible] = useState(false);
  const [clave, setClave] = useState('');
  return (
    <div>
      <Campo etiqueta={etiqueta} error={error} name="password" autoComplete={nueva ? 'new-password' : 'current-password'} maxLength={72} required>
        {(control) => (
          <div className={s.clave}>
            <input {...control} type={visible ? 'text' : 'password'} value={clave} onChange={(e) => setClave(e.target.value)} />
            <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}>
              <i className={`fa-solid ${visible ? 'fa-eye-slash' : 'fa-eye'}`} aria-hidden="true"></i>
            </button>
          </div>
        )}
      </Campo>
      {nueva && (
        <ul className={s.requisitos} aria-label="La contraseña necesita">
          {requisitosDeClave(clave).map(({ texto, cumple }) => (
            <li key={texto} className={cumple ? s.cumple : undefined}>
              <i className={`fa-solid ${cumple ? 'fa-check' : 'fa-circle'}`} aria-hidden="true"></i> {texto}
              {cumple && <span className={ui.soloLector}> (listo)</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
