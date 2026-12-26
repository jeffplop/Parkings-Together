'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useFavoritos } from '../../hooks/useFavoritos';
import { useUsuario } from '../../hooks/useUsuario';
import { textoDistancia } from '../../lib/distancia';
import { duracion, pesos, tarifa } from '../../lib/formato';
import { costoEstadia, disponibilidad, ESTADIAS } from '../../lib/lugares';
import Aviso from '../ui/Aviso';
import Estrellas, { nota } from '../ui/Estrellas';
import Galeria from '../ui/Galeria';
import Resenas from '../ui/Resenas';
import ui from '../ui/ui.module.css';
import { AccionesLugar, BotonFavorito, DetallesLugar } from './DatosLugar';
import s from './lugar.module.css';

const ReservarPlaza = dynamic(() => import('../reserva/ReservarPlaza'), { ssr: false });

function ResumenNotas({ resumen }) {
  return (
    <div className={s.resumen}>
      <p><strong>{nota(resumen.promedio)}</strong><Estrellas valor={resumen.promedio} /></p>
      <ul>
        {[5, 4, 3, 2, 1].map((n) => (
          <li key={n}>
            <span>{n}<span className={ui.soloLector}> estrellas:</span></span>
            <span className={s.barra}><span style={{ width: `${(resumen.distribucion[n] / resumen.total) * 100}%` }}></span></span>
            <span>{resumen.distribucion[n]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Página pública de un estacionamiento, con la reserva incluida.
 * @param {object|null} resenas  { resenas, resumen }; null si no se pudieron leer.
 * @param {Array} cercanos       Otras opciones a pocos minutos.
 */
export default function PaginaLugar({ lugar, resenas, cercanos }) {
  const usuario = useUsuario();
  const favoritos = useFavoritos(usuario);
  const [minutos, setMinutos] = useState(120);
  const [reservando, setReservando] = useState(false);
  const { color, texto } = disponibilidad(lugar);
  const costo = costoEstadia(lugar, minutos);
  const esMio = Boolean(usuario) && lugar.user_id === usuario.id;
  const total = resenas?.resumen.total ?? 0;

  return (
    <div className={s.pagina}>
      <Link href={`/mapa?id=${lugar.id}`} className={s.volver}><i className="fa-solid fa-arrow-left" aria-hidden="true"></i> Ver en el mapa</Link>
      <header className={s.cabecera}>
        <div>
          <h1>{lugar.nombre}</h1>
          <p className={s.meta}>
            {lugar.comuna && <span><i className="fa-solid fa-location-dot" aria-hidden="true"></i> {lugar.comuna}</span>}
            {total > 0 && <a href="#resenas"><i className="fa-solid fa-star" style={{ color: '#fbbf24' }} aria-hidden="true"></i> {nota(resenas.resumen.promedio)} ({total})</a>}
            {lugar.es_pmr && <span><i className="fa-solid fa-wheelchair" aria-hidden="true"></i> Accesible</span>}
          </p>
        </div>
        <BotonFavorito lugar={lugar} usuario={usuario} favoritos={favoritos} />
      </header>

      <div className={s.columnas}>
        <div className={s.contenido}>
          <Galeria fotos={lugar.photos} titulo={lugar.nombre} forma="cuadricula" />
          {lugar.descripcion && (
            <section>
              <h2>Sobre este lugar</h2>
              <p className={s.descripcion}>{lugar.descripcion}</p>
            </section>
          )}
          <section>
            <h2>Detalles</h2>
            <DetallesLugar lugar={lugar} />
            {lugar.user_id && <p className={ui.ayuda}>En el mapa ves un punto aproximado. La dirección exacta aparece cuando se confirma tu reserva.</p>}
          </section>
          <section id="resenas">
            <h2>Reseñas{total > 0 && ` (${total})`}</h2>
            {resenas ? (
              <>
                {total > 0 && <ResumenNotas resumen={resenas.resumen} />}
                <Resenas resenas={resenas.resenas} />
              </>
            ) : (
              <Aviso tipo="atencion">No pudimos cargar las reseñas. Recarga la página para intentarlo de nuevo.</Aviso>
            )}
          </section>
        </div>

        <aside className={s.reserva} aria-label="Reservar">
          <p className={s.cupos}><i className="fa-solid fa-circle" style={{ color }} aria-hidden="true"></i> {texto}{lugar.total_spots > 0 && ` de ${lugar.total_spots}`}</p>
          <label className={s.estadia}>
            <span className={ui.etiqueta}>Me quedo</span>
            <select className={ui.campo} value={minutos} onChange={(e) => setMinutos(Number(e.target.value))}>
              {ESTADIAS.map((m) => <option key={m} value={m}>{duracion(m)}</option>)}
            </select>
          </label>
          <p className={s.costo}><strong>{costo > 0 ? pesos(costo) : 'Gratis'}</strong> {costo > 0 && `por ${duracion(minutos)}`}</p>
          {esMio ? (
            <Link href={`/dashboard?editar=${lugar.id}`} className={`${ui.boton} ${ui.secundario} ${ui.ancho}`}>Es tuyo: editar en el panel</Link>
          ) : (
            <button type="button" className={`${ui.boton} ${ui.primario} ${ui.ancho}`} onClick={() => setReservando(true)}>
              {lugar.libres === 0 ? 'Reservar para otra hora' : 'Reservar'}
            </button>
          )}
          <AccionesLugar lugar={lugar} usuario={usuario} />
        </aside>
      </div>

      {cercanos.length > 0 && (
        <section className={s.cercanos}>
          <h2>Otros cerca de aquí</h2>
          <ul>
            {cercanos.map((p) => (
              <li key={p.id}>
                <Link href={`/estacionamiento/${p.id}`}>
                  <strong>{p.nombre}</strong>
                  <span>a {textoDistancia(p.km)} · {tarifa(p)}</span>
                  <span>{disponibilidad(p).texto}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {reservando && <ReservarPlaza lugar={lugar} onCerrar={() => setReservando(false)} />}
    </div>
  );
}
