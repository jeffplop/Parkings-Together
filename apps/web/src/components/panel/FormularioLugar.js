'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { api, mensajeDeError } from '../../lib/api';
import { splitAmount } from '../../lib/fees';
import { borrarFotos } from '../../lib/imagen';
import { VEHICULOS } from '../../lib/vehiculos';
import Aviso from '../ui/Aviso';
import Campo from '../ui/Campo';
import ui from '../ui/ui.module.css';
import Fotos from './Fotos';
import Precios from './Precios';
import Ubicacion from './Ubicacion';
import s from './panel.module.css';

const PANEL = '/dashboard?como=anfitrion';
const texto = (v) => (v ? String(v) : '');

/** Publicar un estacionamiento o, con `lugar`, editarlo. */
export default function FormularioLugar({ usuario, plan, lugar }) {
  const router = useRouter();
  const [ubicacion, setUbicacion] = useState({
    direccion: texto(lugar?.direccion),
    comuna: texto(lugar?.comuna),
    punto: lugar ? { lat: Number(lugar.lat), lng: Number(lugar.lng) } : null,
  });
  const [precios, setPrecios] = useState({ hora: texto(lugar?.precio_hora), dia: texto(lugar?.price_per_day), minuto: texto(lugar?.price_per_minute) });
  const [fotos, setFotos] = useState(lugar?.photos ?? []);
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const { feePct } = splitAmount(0, plan);

  function ubicar(cambio) {
    setUbicacion(cambio);
    setErrores((previos) => ({ ...previos, direccion: undefined, punto: undefined }));
  }

  async function guardar(e) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const campos = new FormData(formulario);
    const vehiculos = campos.getAll('vehiculo');
    const faltas = {
      ...(!ubicacion.punto && { punto: 'Falta marcar la ubicación en el mapa.' }),
      ...(ubicacion.porRevisar && { direccion: 'Cambiaste la dirección y la marca sigue donde estaba. Pulsa «Ubicar en el mapa» o muévela; si ya está bien, guarda otra vez.' }),
      ...(!campos.get('nombre').trim() && { nombre: 'Ponle un nombre para reconocerlo.' }),
      ...(vehiculos.length === 0 && { vehiculo: 'Elige al menos un tipo de vehículo.' }),
      ...(!(Number(precios.hora) > 0) && { precioHora: 'Indica cuánto cobras por hora.' }),
    };
    setErrores(faltas);
    setError(null);
    setUbicacion((previa) => ({ ...previa, porRevisar: false })); // se avisa una vez
    const [primera] = Object.keys(faltas);
    if (primera) {
      const campo = formulario.elements[primera === 'punto' ? 'direccion' : primera];
      return (campo.length ? campo[0] : campo).focus();
    }

    const datos = {
      nombre: campos.get('nombre'), descripcion: campos.get('descripcion'), totalSpots: campos.get('totalSpots'),
      esPmr: campos.has('esPmr'), allowedVehicleTypes: vehiculos, photos: fotos,
      direccion: ubicacion.direccion, comuna: ubicacion.comuna, ...ubicacion.punto,
      precioHora: precios.hora, pricePerDay: precios.dia, pricePerMinute: precios.minuto,
    };
    setOcupado(true);
    const res = lugar ? await api.mapas.actualizarEstacionamiento(lugar.id, datos) : await api.mapas.crearEstacionamiento(datos);
    if (!res.success) {
      setOcupado(false);
      return setError(mensajeDeError(res, 'No pudimos guardar. Lo que escribiste sigue aquí; inténtalo de nuevo.'));
    }
    void borrarFotos('parking-photos', (lugar?.photos ?? []).filter((f) => !fotos.includes(f)));
    toast.success(lugar ? 'Cambios guardados.' : 'Tu lugar ya está publicado.');
    return router.push(PANEL);
  }

  return (
    <form className={s.formulario} onSubmit={guardar} noValidate>
      <Link href={PANEL} className={s.volver}><i className="fa-solid fa-arrow-left" aria-hidden="true"></i> Volver al panel</Link>
      <h1 className={ui.titulo}>{lugar ? `Editar ${lugar.nombre}` : 'Publicar un lugar'}</h1>
      {!lugar && <p className={ui.bajada}>Es gratis. Descontamos un {feePct} % solo cuando te pagan una reserva con tarjeta.</p>}

      <section>
        <h2>¿Dónde está?</h2>
        <Ubicacion valor={ubicacion} onCambio={ubicar} errores={errores} />
      </section>

      <section>
        <h2>¿Cómo es?</h2>
        <div className={s.campos}>
          <div className={s.nombreYPlazas}>
            <Campo etiqueta="Nombre" name="nombre" defaultValue={texto(lugar?.nombre)} maxLength={120} placeholder="Casa con patio techado" error={errores.nombre} required />
            <Campo etiqueta="Plazas" name="totalSpots" type="number" inputMode="numeric" min={1} max={1000} defaultValue={lugar?.total_spots ?? 1} required />
          </div>
          <Campo etiqueta="Descripción" name="descripcion" defaultValue={texto(lugar?.descripcion)} maxLength={1000} ayuda="Cómo se entra, ancho del acceso, si es techado, a qué hora se puede llegar.">
            {(control) => <textarea rows={4} {...control} />}
          </Campo>
          <fieldset className={s.vehiculos} aria-describedby="falta-vehiculo">
            <legend className={ui.etiqueta}>¿Qué vehículos caben?</legend>
            {Object.entries(VEHICULOS).map(([id, { nombre, icono }]) => (
              <label key={id}>
                <input type="checkbox" name="vehiculo" value={id} defaultChecked={(lugar?.allowed_vehicle_types ?? ['car']).includes(id)} />
                <i className={`fa-solid ${icono}`} aria-hidden="true"></i> {nombre}
              </label>
            ))}
            <p id="falta-vehiculo" className={ui.errorDeCampo}>{errores.vehiculo}</p>
          </fieldset>
          <label className={s.casilla}>
            <input type="checkbox" name="esPmr" defaultChecked={Boolean(lugar?.es_pmr)} />
            <span>Tiene plazas accesibles <small>Con espacio al costado para bajar una silla de ruedas y acceso sin escalones.</small></span>
          </label>
          <Fotos usuarioId={usuario.id} fotos={fotos} onCambio={setFotos} onOcupado={setOcupado} />
        </div>
      </section>

      <section>
        <h2>¿Cuánto cobras?</h2>
        <Precios valor={precios} onCambio={setPrecios} punto={ubicacion.punto} plan={plan} error={errores.precioHora} />
      </section>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className={s.botones}>
        <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={ocupado}>{lugar ? 'Guardar cambios' : 'Publicar'}</button>
        <Link href={PANEL} className={`${ui.boton} ${ui.secundario}`}>Cancelar</Link>
      </div>
    </form>
  );
}
