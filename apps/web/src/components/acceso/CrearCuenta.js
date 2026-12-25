import { useState } from 'react';
import Link from 'next/link';
import { supabase } from '@parkings/supabase-db';
import { leerRegistro, mensajeDeAcceso, TIPOS_DE_VEHICULO } from '../../lib/acceso';
import { api, mensajeDeError } from '../../lib/api';
import Aviso from '../ui/Aviso';
import Campo, { enfocarError } from '../ui/Campo';
import ui from '../ui/ui.module.css';
import CampoClave from './CampoClave';
import s from './acceso.module.css';

const ROLES = [
  ['cliente', 'fa-car', 'Estacionar', 'Busco y reservo plazas'],
  ['arrendador', 'fa-square-parking', 'Arrendar mi espacio', 'Publico y recibo reservas'],
];

export default function CrearCuenta({ enlace }) {
  const [rol, setRol] = useState('cliente');
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const campos = Object.fromEntries(new FormData(formulario));
    const cuerpo = { ...campos, acepta_terminos: campos.acepta_terminos === 'on' };
    const { datos, errores: faltas } = leerRegistro(cuerpo);
    setErrores(faltas);
    setError(null);
    if (Object.keys(faltas).length > 0) return enfocarError(formulario, faltas);

    setEnviando(true);
    const res = await api.cuenta.crear(cuerpo);
    if (!res.success) {
      setEnviando(false);
      return setError(mensajeDeError(res, 'No pudimos crear tu cuenta. Inténtalo de nuevo.'));
    }
    const { error: fallo } = await supabase.auth.signInWithPassword({ email: datos.email, password: datos.password });
    if (!fallo) return undefined;
    setEnviando(false);
    return setError(`Tu cuenta quedó creada, pero no pudimos ingresar. ${mensajeDeAcceso(fallo)}`);
  }

  return (
    <form className={s.formulario} onSubmit={enviar} noValidate>
      <fieldset className={s.roles}>
        <legend className={ui.etiqueta}>¿Qué quieres hacer?</legend>
        {ROLES.map(([id, icono, titulo, texto]) => (
          <label key={id}>
            <input type="radio" name="rol" value={id} checked={rol === id} onChange={() => setRol(id)} />
            <i className={`fa-solid ${icono}`} aria-hidden="true"></i>
            <strong>{titulo}</strong>
            <span>{texto}</span>
          </label>
        ))}
        <p className={ui.ayuda}>Es solo para empezar: con la misma cuenta puedes hacer las dos cosas.</p>
      </fieldset>

      <div className={s.par}>
        <Campo etiqueta="Nombre" name="nombre" autoComplete="given-name" maxLength={60} error={errores.nombre} required />
        <Campo etiqueta="Apellido" name="apellido" autoComplete="family-name" maxLength={60} error={errores.apellido} required />
      </div>
      <Campo etiqueta="Correo" name="email" type="email" autoComplete="email" error={errores.email} required />
      <CampoClave nueva error={errores.password} />

      <details className={s.opcional} open={errores.telefono || errores.patente ? true : undefined}>
        <summary>Agregar {rol === 'cliente' ? 'mi vehículo y teléfono' : 'mi teléfono y empresa'} (opcional)</summary>
        <div>
          <Campo etiqueta="Teléfono" name="telefono" type="tel" autoComplete="tel" placeholder="+56 9 1234 5678" error={errores.telefono} />
          {rol === 'cliente' ? (
            <div className={s.par}>
              <Campo etiqueta="Vehículo" name="tipo_vehiculo" defaultValue="auto">
                {(control) => <select {...control}>{Object.entries(TIPOS_DE_VEHICULO).map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}</select>}
              </Campo>
              <Campo etiqueta="Patente" name="patente" autoCapitalize="characters" autoComplete="off" maxLength={10} placeholder="ABCD12" error={errores.patente} />
            </div>
          ) : (
            <Campo etiqueta="Empresa o razón social" name="empresa" autoComplete="organization" maxLength={120} />
          )}
        </div>
      </details>

      <div>
        <label className={s.acepto}>
          <input type="checkbox" name="acepta_terminos" aria-invalid={errores.acepta_terminos ? true : undefined} aria-describedby="acepto-error" />
          <span>Acepto los <Link href="/terminos" target="_blank">términos de uso</Link> y la <Link href="/privacidad" target="_blank">política de privacidad</Link>.</span>
        </label>
        <p id="acepto-error" className={ui.errorDeCampo}>{errores.acepta_terminos}</p>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="submit" className={`${ui.boton} ${ui.primario} ${ui.ancho}`} disabled={enviando}>{enviando ? 'Creando tu cuenta…' : 'Crear cuenta'}</button>
      <p className={s.cambio}>¿Ya tienes cuenta? <Link href={enlace('ingresar')}>Ingresa</Link></p>
    </form>
  );
}
