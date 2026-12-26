'use client';
import { useState } from 'react';
import { mesYAnio } from '../../lib/formato';
import Estrellas from './Estrellas';
import Foto from './Foto';
import { Visor } from './Galeria';
import s from './Resenas.module.css';

/** Lista de reseñas, como las entrega /api/resenas. */
export default function Resenas({ resenas }) {
  const [foto, setFoto] = useState(null);
  if (resenas.length === 0) {
    return <p className={s.vacio}>Todavía no hay reseñas. Las escriben los conductores después de estacionar aquí.</p>;
  }
  return (
    <>
      <ul className={s.lista}>
        {resenas.map((r) => (
          <li key={r.id}>
            <div className={s.cabecera}>
              <Foto src={r.avatar_url} alt="" width="38" height="38" className={s.avatar} respaldo={<span className={s.avatar} aria-hidden="true">{r.autor[0].toUpperCase()}</span>} />
              <div>
                <strong>{r.autor}</strong>
                <span className={s.fecha}>Estacionó aquí · {mesYAnio(r.created_at)}</span>
              </div>
              <Estrellas valor={r.calificacion} tamano="0.75rem" />
            </div>
            {r.comentario && <p>{r.comentario}</p>}
            {r.review_photo_url && (
              <button type="button" className={s.foto} onClick={() => setFoto(r)} aria-label={`Ampliar la foto de ${r.autor}`}>
                <Foto src={r.review_photo_url} alt="" width="160" height="120" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {foto && <Visor fotos={[foto.review_photo_url]} titulo={`Foto de ${foto.autor}`} onCerrar={() => setFoto(null)} />}
    </>
  );
}
