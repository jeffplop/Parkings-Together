'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { api, mensajeDeError } from '../../lib/api';
import { pesos } from '../../lib/formato';
import { nombresDeVehiculos } from '../../lib/vehiculos';
import ui from '../ui/ui.module.css';
import s from './lugar.module.css';

const TARIFAS = [
  ['price_per_minute', 'Por minuto'],
  ['precio_hora', 'Por hora'],
  ['price_per_day', 'Por día'],
];

/** Tarifas, vehículos que caben y quién lo ofrece. */
export function DetallesLugar({ lugar }) {
  const tarifas = TARIFAS.filter(([campo]) => Number(lugar[campo]) > 0);
  return (
    <dl className={s.detalles}>
      {tarifas.length === 0 && <div><dt>Precio</dt><dd>Gratis</dd></div>}
      {tarifas.map(([campo, etiqueta]) => <div key={campo}><dt>{etiqueta}</dt><dd>{pesos(lugar[campo])}</dd></div>)}
      <div><dt>Vehículos</dt><dd>{nombresDeVehiculos(lugar.allowed_vehicle_types)}</dd></div>
      <div><dt>Lo ofrece</dt><dd>{lugar.arrendador || 'Anfitrión de Parkings Together'}</dd></div>
      {lugar.es_pmr && <div><dt>Accesible</dt><dd><i className="fa-solid fa-wheelchair" aria-hidden="true"></i> Tiene plaza para movilidad reducida</dd></div>}
    </dl>
  );
}

/** Guarda o quita de favoritos. Sin sesión, lleva a iniciarla y vuelve a esta página. */
export function BotonFavorito({ lugar, usuario, favoritos }) {
  const router = useRouter();
  const esFavorito = favoritos.ids.has(lugar.id);

  async function alternar() {
    if (!usuario) return router.push(`/auth?redirectTo=${encodeURIComponent(`/estacionamiento/${lugar.id}`)}`);
    const fallo = await favoritos.alternar(lugar.id);
    return fallo && toast.error(fallo);
  }
  return (
    <button type="button" className={s.favorito} onClick={alternar} aria-pressed={esFavorito} aria-label="Guardar en favoritos">
      <i className={`fa-${esFavorito ? 'solid' : 'regular'} fa-star`} aria-hidden="true"></i>
    </button>
  );
}

/** Usa el menú de compartir del teléfono; si no hay, copia el enlace. */
async function compartir({ id, nombre, comuna }) {
  const url = `${window.location.origin}/estacionamiento/${id}`;
  if (navigator.share) {
    await navigator.share({ title: nombre, text: [nombre, comuna].filter(Boolean).join(', '), url }).catch(() => {}); // la persona cerró el menú
    return;
  }
  await navigator.clipboard.writeText(url).then(
    () => toast.success('Enlace copiado'),
    () => toast.error('No pudimos copiar el enlace.'),
  );
}

export function AccionesLugar({ lugar, usuario }) {
  const router = useRouter();
  const [abriendoChat, setAbriendoChat] = useState(false);
  const boton = `${ui.boton} ${ui.secundario} ${ui.compacto}`;

  async function escribir() {
    if (!usuario) return router.push(`/auth?redirectTo=${encodeURIComponent(`/estacionamiento/${lugar.id}`)}`);
    setAbriendoChat(true);
    const res = await api.chat.iniciar(lugar.id);
    if (res.success) return router.push(`/mensajes?c=${res.data.id}`);
    setAbriendoChat(false);
    return toast.error(mensajeDeError(res, 'No pudimos abrir la conversación. Inténtalo de nuevo.'));
  }

  return (
    <div className={s.acciones}>
      {/* De una casa particular se publica un punto aproximado: sirve para ver el barrio, no para llegar. */}
      <a className={boton} href={`https://www.google.com/maps/${lugar.user_id ? 'search/?api=1&query' : 'dir/?api=1&destination'}=${lugar.lat},${lugar.lng}`} target="_blank" rel="noopener noreferrer">
        <i className="fa-solid fa-diamond-turn-right" aria-hidden="true"></i> {lugar.user_id ? 'Ver la zona' : 'Cómo llegar'}
      </a>
      {lugar.user_id && lugar.user_id !== usuario?.id && (
        <button type="button" className={boton} onClick={escribir} disabled={abriendoChat}>
          <i className="fa-solid fa-comment" aria-hidden="true"></i> Escribir al anfitrión
        </button>
      )}
      <button type="button" className={boton} onClick={() => compartir(lugar)}>
        <i className="fa-solid fa-share-nodes" aria-hidden="true"></i> Compartir
      </button>
    </div>
  );
}
