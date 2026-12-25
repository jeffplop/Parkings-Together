import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { useResenas } from '../../hooks/useResenas';
import { api, mensajeDeError } from '../../lib/api';
import { minutosAPie, textoDistancia } from '../../lib/distancia';
import { duracion, pesos } from '../../lib/formato';
import { costoEstadia, disponibilidad } from '../../lib/lugares';
import { nombresDeVehiculos } from '../../lib/vehiculos';
import { nota } from '../ui/Estrellas';
import FalloDeCarga from '../ui/FalloDeCarga';
import Galeria from '../ui/Galeria';
import Resenas from '../ui/Resenas';
import ui from '../ui/ui.module.css';
import s from './mapa.module.css';

const TARIFAS = [
  ['price_per_minute', 'Por minuto'],
  ['precio_hora', 'Por hora'],
  ['price_per_day', 'Por día'],
];

/** Comparte la ficha pública. Devuelve true si copió el enlace (para avisarlo). */
async function compartir({ id, nombre, comuna }) {
  const url = `${window.location.origin}/estacionamiento/${id}`;
  if (navigator.share) {
    await navigator.share({ title: nombre, text: `${nombre}${comuna ? `, ${comuna}` : ''}`, url }).catch(() => {});
    return false;
  }
  await navigator.clipboard.writeText(url);
  return true;
}

/** Detalle del estacionamiento elegido en el mapa. */
export default function FichaPlaza({ lugar, minutos, usuario, favoritos, onCerrar, onReservar }) {
  const router = useRouter();
  const titulo = useRef(null);
  const [abriendoChat, setAbriendoChat] = useState(false);
  const { cargando, error, resenas, resumen, reintentar } = useResenas(lugar.id);
  const { color, texto } = disponibilidad(lugar);
  const costo = costoEstadia(lugar, minutos);
  const esMio = Boolean(usuario && lugar.user_id === usuario.id);
  const esFavorito = favoritos.ids.has(lugar.id);
  const tarifas = TARIFAS.filter(([campo]) => Number(lugar[campo]) > 0);

  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
  }, [lugar.id]);

  const pedirSesion = () => router.push(`/auth?redirectTo=${encodeURIComponent(`/mapa?id=${lugar.id}`)}`);

  async function alternarFavorito() {
    if (!usuario) return pedirSesion();
    const fallo = await favoritos.alternar(lugar.id);
    if (fallo) toast.error(fallo);
    return undefined;
  }

  async function escribir() {
    if (!usuario) return pedirSesion();
    setAbriendoChat(true);
    const res = await api.chat.iniciar(lugar.id);
    if (res.success) return router.push(`/mensajes?c=${res.data.id}`);
    setAbriendoChat(false);
    return toast.error(mensajeDeError(res, 'No pudimos abrir la conversación. Inténtalo de nuevo.'));
  }

  return (
    <article className={s.ficha}>
      <div className={s.fichaBarra}>
        <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={onCerrar}>
          <i className="fa-solid fa-arrow-left" aria-hidden="true"></i> Volver a la lista
        </button>
        <button type="button" className={s.favorito} onClick={alternarFavorito} aria-pressed={esFavorito} aria-label="Guardar en favoritos">
          <i className={`fa-${esFavorito ? 'solid' : 'regular'} fa-star`} aria-hidden="true"></i>
        </button>
      </div>

      <div className={s.fichaCuerpo}>
        <div>
          <h2 ref={titulo} tabIndex={-1}>{lugar.nombre}</h2>
          <p className={s.datos}>
            {lugar.comuna && <span><i className="fa-solid fa-location-dot" aria-hidden="true"></i> {lugar.comuna}</span>}
            {lugar.km !== undefined && lugar.km > 0.02 && <span>{lugar.km < 2.5 ? `${minutosAPie(lugar.km)} min a pie` : `a ${textoDistancia(lugar.km)}`}</span>}
            {resumen?.total > 0 && <span><i className="fa-solid fa-star" style={{ color: '#fbbf24' }} aria-hidden="true"></i> {nota(resumen.promedio)} ({resumen.total})</span>}
          </p>
          <p className={s.cupos}><i className="fa-solid fa-circle" style={{ color }} aria-hidden="true"></i> {texto}{lugar.total_spots > 0 && ` de ${lugar.total_spots}`}</p>
        </div>

        <Galeria fotos={lugar.photos} titulo={lugar.nombre} />
        {lugar.descripcion && <p className={s.descripcion}>{lugar.descripcion}</p>}

        <dl className={s.detalles}>
          {tarifas.length === 0 && <div><dt>Precio</dt><dd>Gratis</dd></div>}
          {tarifas.map(([campo, etiqueta]) => <div key={campo}><dt>{etiqueta}</dt><dd>{pesos(lugar[campo])}</dd></div>)}
          <div><dt>Vehículos</dt><dd>{nombresDeVehiculos(lugar.allowed_vehicle_types)}</dd></div>
          <div><dt>Lo ofrece</dt><dd>{lugar.arrendador || 'Anfitrión de Parkings Together'}</dd></div>
          {lugar.es_pmr && <div><dt>Accesible</dt><dd><i className="fa-solid fa-wheelchair" aria-hidden="true"></i> Tiene plaza para movilidad reducida</dd></div>}
        </dl>

        <div className={s.acciones}>
          <a className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} href={`https://www.google.com/maps/dir/?api=1&destination=${lugar.lat},${lugar.lng}`} target="_blank" rel="noopener noreferrer">
            <i className="fa-solid fa-diamond-turn-right" aria-hidden="true"></i> Cómo llegar
          </a>
          {lugar.user_id && !esMio && (
            <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={escribir} disabled={abriendoChat}>
              <i className="fa-solid fa-comment" aria-hidden="true"></i> Escribir al anfitrión
            </button>
          )}
          <button
            type="button"
            className={`${ui.boton} ${ui.secundario} ${ui.compacto}`}
            onClick={() => compartir(lugar).then((copiado) => copiado && toast.success('Enlace copiado')).catch(() => toast.error('No pudimos copiar el enlace.'))}
          >
            <i className="fa-solid fa-share-nodes" aria-hidden="true"></i> Compartir
          </button>
        </div>

        <section aria-labelledby="titulo-resenas">
          <h3 id="titulo-resenas">Reseñas{resumen?.total > 0 && ` (${resumen.total})`}</h3>
          {cargando && <p role="status">Cargando reseñas…</p>}
          {error && <FalloDeCarga texto="No pudimos cargar las reseñas." onReintentar={reintentar} />}
          {!cargando && !error && <Resenas resenas={resenas.slice(0, 3)} />}
          {resenas.length > 3 && <Link href={`/estacionamiento/${lugar.id}`} className={s.masResenas}>Ver las {resenas.length} reseñas</Link>}
        </section>
      </div>

      <div className={s.fichaPie}>
        {esMio ? (
          <Link href="/dashboard" className={`${ui.boton} ${ui.secundario} ${ui.ancho}`}>Es tu publicación: ir al panel</Link>
        ) : (
          <>
            <p><strong>{costo > 0 ? pesos(costo) : 'Gratis'}</strong>{costo > 0 && <small> por {duracion(minutos)}</small>}</p>
            <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={onReservar}>
              {lugar.libres === 0 ? 'Reservar para otra hora' : 'Reservar'}
            </button>
          </>
        )}
      </div>
    </article>
  );
}
