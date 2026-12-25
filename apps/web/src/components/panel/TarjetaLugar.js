import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { consejosPara } from '../../lib/anuncio';
import { api, mensajeDeError } from '../../lib/api';
import { tarifa } from '../../lib/formato';
import Foto from '../ui/Foto';
import ui from '../ui/ui.module.css';
import s from './panel.module.css';

const SECUNDARIO = `${ui.boton} ${ui.secundario} ${ui.compacto}`;

/**
 * Un estacionamiento del anfitrión, con lo que cambia a diario: plazas ocupadas y si se ve.
 * @param {Function} onCambio  (cambios) => aplicarlos en pantalla.
 * @param {object} [seleccion] { elegido, alternar } mientras se eligen varios.
 */
export default function TarjetaLugar({ lugar, onCambio, onEliminar, seleccion }) {
  const [guardando, setGuardando] = useState(false);
  const { id, nombre, comuna, photos, total_spots: total, occupied_spots: ocupadas, activo } = lugar;
  const [consejo] = consejosPara(lugar);
  const cual = <span className={ui.soloLector}> {nombre}</span>; // con varios, los botones se llaman igual

  async function guardar(peticion, cambios) {
    setGuardando(true);
    onCambio(cambios);
    const res = await peticion;
    setGuardando(false);
    if (res.success) return;
    onCambio({ occupied_spots: ocupadas, activo });
    toast.error(mensajeDeError(res));
  }
  const ocupar = (n) => guardar(api.mapas.actualizarOcupacion(id, n), { occupied_spots: n });

  return (
    <article className={`${s.lugar} ${activo ? '' : s.oculto}`}>
      <Foto src={photos?.[0]} alt="" className={s.foto} respaldo={<span className={s.foto}><i className="fa-solid fa-square-parking" aria-hidden="true"></i></span>} />
      <div className={s.cuerpo}>
        <header>
          <h3><Link href={activo ? `/estacionamiento/${id}` : `/dashboard?editar=${id}`}>{nombre}</Link></h3>
          <span className={activo ? s.publicado : s.pausado}>{activo ? 'Publicado' : 'Oculto'}</span>
        </header>
        <p className={s.detalle}>{[comuna, tarifa(lugar)].filter(Boolean).join(' · ')}</p>

        <div className={s.ocupacion} role="group" aria-label={`Plazas ocupadas sin reserva en ${nombre}`}>
          <button type="button" onClick={() => ocupar(ocupadas - 1)} disabled={guardando || ocupadas <= 0} aria-label="Se fue un vehículo">−</button>
          <p aria-live="polite"><strong>{ocupadas} de {total}</strong> ocupadas sin reserva</p>
          <button type="button" onClick={() => ocupar(ocupadas + 1)} disabled={guardando || ocupadas >= total} aria-label="Llegó un vehículo">+</button>
        </div>

        {consejo && <p className={s.consejo}><i className="fa-solid fa-lightbulb" aria-hidden="true"></i> <Link href={`/dashboard?editar=${id}`}>{consejo}</Link></p>}

        <div className={s.acciones}>
          {seleccion ? (
            <label className={s.casilla}><input type="checkbox" checked={seleccion.elegido} onChange={seleccion.alternar} /> Elegir{cual}</label>
          ) : (
            <>
              <Link href={`/dashboard?editar=${id}`} className={SECUNDARIO}>Editar{cual}</Link>
              <button type="button" className={SECUNDARIO} disabled={guardando} onClick={() => guardar(api.mapas.toggleActivar(id), { activo: !activo })}>{activo ? 'Ocultar' : 'Publicar'}{cual}</button>
              <button type="button" className={`${ui.boton} ${ui.peligro} ${ui.compacto}`} disabled={guardando} onClick={onEliminar}>Eliminar{cual}</button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
