import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useResenas } from '../../hooks/useResenas';
import { minutosAPie, textoDistancia } from '../../lib/distancia';
import { duracion, pesos } from '../../lib/formato';
import { costoEstadia, disponibilidad } from '../../lib/lugares';
import { AccionesLugar, BotonFavorito, DetallesLugar } from '../lugar/DatosLugar';
import { nota } from '../ui/Estrellas';
import FalloDeCarga from '../ui/FalloDeCarga';
import Galeria from '../ui/Galeria';
import Resenas from '../ui/Resenas';
import ui from '../ui/ui.module.css';
import s from './mapa.module.css';

/** Detalle del estacionamiento elegido en el mapa. */
export default function FichaPlaza({ lugar, minutos, usuario, favoritos, onCerrar, onReservar }) {
  const titulo = useRef(null);
  const { cargando, error, resenas, resumen, reintentar } = useResenas(lugar.id);
  const { color, texto } = disponibilidad(lugar);
  const costo = costoEstadia(lugar, minutos);
  const esMio = Boolean(usuario && lugar.user_id === usuario.id);

  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
  }, [lugar.id]);

  return (
    <article className={s.ficha}>
      <div className={s.fichaBarra}>
        <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={onCerrar}>
          <i className="fa-solid fa-arrow-left" aria-hidden="true"></i> Volver a la lista
        </button>
        <BotonFavorito lugar={lugar} usuario={usuario} favoritos={favoritos} />
      </div>

      <div className={s.fichaCuerpo}>
        <div>
          <h1 ref={titulo} tabIndex={-1}>{lugar.nombre}</h1>
          <p className={s.datos}>
            {lugar.comuna && <span><i className="fa-solid fa-location-dot" aria-hidden="true"></i> {lugar.comuna}</span>}
            {lugar.km !== undefined && lugar.km > 0.02 && <span>{lugar.km < 2.5 ? `${minutosAPie(lugar.km)} min a pie` : `a ${textoDistancia(lugar.km)}`}</span>}
            {resumen?.total > 0 && <span><i className="fa-solid fa-star" style={{ color: '#fbbf24' }} aria-hidden="true"></i> {nota(resumen.promedio)} ({resumen.total})</span>}
          </p>
          <p className={s.cupos}><i className="fa-solid fa-circle" style={{ color }} aria-hidden="true"></i> {texto}{lugar.total_spots > 0 && ` de ${lugar.total_spots}`}</p>
        </div>

        <Galeria fotos={lugar.photos} titulo={lugar.nombre} />
        {lugar.descripcion && <p className={s.descripcion}>{lugar.descripcion}</p>}

        <DetallesLugar lugar={lugar} />
        <AccionesLugar lugar={lugar} usuario={usuario} />

        <section aria-labelledby="titulo-resenas">
          <h2 id="titulo-resenas">Reseñas{resumen?.total > 0 && ` (${resumen.total})`}</h2>
          {cargando && <p role="status">Cargando reseñas…</p>}
          {error && <FalloDeCarga texto="No pudimos cargar las reseñas." onReintentar={reintentar} />}
          {!cargando && !error && <Resenas resenas={resenas.slice(0, 3)} />}
          {resenas.length > 3 && <Link href={`/estacionamiento/${lugar.id}`} className={s.masResenas}>Ver las {resenas.length} reseñas</Link>}
        </section>
      </div>

      <div className={s.fichaPie}>
        {esMio ? (
          <Link href={`/dashboard?editar=${lugar.id}`} className={`${ui.boton} ${ui.secundario} ${ui.ancho}`}>Es tu publicación: ir al panel</Link>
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
