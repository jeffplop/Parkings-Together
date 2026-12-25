'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '../../lib/api';
import Estrellas from '../ui/Estrellas';
import s from './inicio.module.css';

/** Con menos, la sección se vería vacía. */
const MINIMO = 3;

/** Las últimas opiniones, buenas o malas: no se eligen las mejores. */
export default function Opiniones() {
  const [opiniones, setOpiniones] = useState([]);
  useEffect(() => {
    void api.mapas.ultimasResenas().then((res) => { if (res.success) setOpiniones(res.data); });
  }, []);
  if (opiniones.length < MINIMO) return null;
  return (
    <section className={s.seccion} aria-labelledby="opiniones">
      <h2 id="opiniones">Las últimas opiniones</h2>
      <ul className={s.opiniones}>
        {opiniones.map((o) => (
          <li key={o.id}>
            <Estrellas valor={o.calificacion} />
            <blockquote>{o.comentario}</blockquote>
            <p>{o.autor}, en <Link href={`/estacionamiento/${o.lugar.id}`}>{o.lugar.nombre}</Link></p>
          </li>
        ))}
      </ul>
    </section>
  );
}
