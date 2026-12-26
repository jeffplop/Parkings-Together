import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { errorDeSuplantacion, telefonoValido } from '../../lib/acceso';
import { borrarFotos, subirFoto } from '../../lib/imagen';
import Aviso from '../ui/Aviso';
import Campo, { enfocarError } from '../ui/Campo';
import Foto from '../ui/Foto';
import ui from '../ui/ui.module.css';
import s from './cuenta.module.css';

const LADO_AVATAR = 400;
const NO_GUARDO = 'No pudimos guardar. Revisa tu conexión e inténtalo de nuevo.';

function Avatar({ perfil, guardar }) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState(null);

  async function cambiar(e) {
    const [archivo] = e.target.files;
    e.target.value = '';
    if (!archivo) return;
    setSubiendo(true);
    setError(null);
    try {
      const nueva = await subirFoto('avatars', perfil.id, archivo, LADO_AVATAR);
      const guardado = await guardar({ avatar_url: nueva });
      // La que no quedó en el perfil se borra: la anterior o, si falló, la nueva.
      void borrarFotos('avatars', [guardado ? perfil.avatar_url : nueva].filter(Boolean));
      if (!guardado) setError(NO_GUARDO);
    } catch (fallo) {
      setError(fallo.message);
    }
    setSubiendo(false);
  }

  return (
    <div className={s.avatar}>
      <Foto src={perfil.avatar_url} alt="Tu foto" respaldo={<span aria-hidden="true">{(perfil.nombre || '?').charAt(0).toUpperCase()}</span>} />
      <div>
        <label className={`${ui.boton} ${ui.secundario} ${ui.compacto} ${s.elegir}`}>
          <input type="file" className={ui.soloLector} accept="image/jpeg,image/png,image/webp" onChange={cambiar} disabled={subiendo} />
          {subiendo ? 'Subiendo…' : 'Cambiar foto'}
        </label>
        <p className={ui.ayuda}>Se ve junto a las reseñas que escribes.</p>
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
    </div>
  );
}

/** Nombre, teléfono, foto y accesibilidad. */
export default function MisDatos({ perfil, guardar }) {
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    const campos = new FormData(e.currentTarget);
    const nombre = campos.get('nombre').trim().replace(/\s+/g, ' ');
    const telefono = campos.get('telefono').trim() || null;
    const faltas = {
      nombre: nombre.length < 2 ? 'Escribe tu nombre.' : errorDeSuplantacion(nombre),
      telefono: telefono && !telefonoValido(telefono) ? 'Escríbelo solo con números, por ejemplo +56 9 1234 5678.' : undefined,
    };
    setErrores(faltas);
    setError(null);
    if (faltas.nombre || faltas.telefono) return enfocarError(e.currentTarget, faltas);
    setGuardando(true);
    const guardado = await guardar({ nombre, telefono, requiere_pmr: campos.has('requiere_pmr') });
    setGuardando(false);
    return guardado ? toast.success('Datos guardados.') : setError(NO_GUARDO);
  }

  return (
    <>
      <Avatar perfil={perfil} guardar={guardar} />
      <form className={s.formulario} onSubmit={enviar} noValidate>
        <Campo etiqueta="Nombre y apellido" name="nombre" defaultValue={perfil.nombre ?? ''} maxLength={120} autoComplete="name" error={errores.nombre} ayuda="Las demás personas ven tu nombre y la inicial del apellido." required />
        <Campo etiqueta="Teléfono" name="telefono" type="tel" defaultValue={perfil.telefono ?? ''} maxLength={16} autoComplete="tel" placeholder="+56 9 1234 5678" error={errores.telefono} ayuda="No se lo mostramos a nadie." />
        <label className={s.casilla}>
          <input type="checkbox" name="requiere_pmr" defaultChecked={Boolean(perfil.requiere_pmr)} />
          <span>Necesito plazas accesibles <small>El mapa partirá mostrando solo las que tienen acceso para movilidad reducida.</small></span>
        </label>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
      </form>
    </>
  );
}
