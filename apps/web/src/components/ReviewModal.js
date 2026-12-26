import { useEffect, useMemo, useState } from 'react';
import { api, mensajeDeError } from '../lib/api';
import { borrarFotos, subirFoto } from '../lib/imagen';
import s from './reservas/reservas.module.css';
import Aviso from './ui/Aviso';
import Dialogo from './ui/Dialogo';
import Foto from './ui/Foto';
import ui from './ui/ui.module.css';

const SIGNIFICADO = ['', 'Muy malo', 'Malo', 'Regular', 'Bueno', 'Excelente'];
const LARGO_MAXIMO = 500;

/** Escribe o edita la reseña de una reserva terminada. `onSubmit` recibe el mensaje de éxito. */
export default function ReviewModal({ reserva, usuarioId, onClose, onSubmit }) {
  const editar = Boolean(reserva.calificacion);
  const [nota, setNota] = useState(reserva.calificacion ?? 0);
  const [comentario, setComentario] = useState(reserva.comentario ?? '');
  const [archivo, setArchivo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);

  const vistaPrevia = useMemo(() => archivo && URL.createObjectURL(archivo), [archivo]);
  useEffect(() => () => { if (vistaPrevia) URL.revokeObjectURL(vistaPrevia); }, [vistaPrevia]);

  async function enviar(e) {
    e.preventDefault();
    if (!nota) return setError('Elige cuántas estrellas le das.');
    setEnviando(true);
    setError(null);
    try {
      const foto = archivo && (await subirFoto('review-photos', usuarioId, archivo));
      const res = await api.reservas.calificar(reserva.id, nota, comentario.trim() || null, foto, editar);
      // La foto que ya no se usa, sea la anterior o la que no se alcanzó a guardar.
      if (foto) void borrarFotos('review-photos', [res.success ? reserva.review_photo_url : foto].filter(Boolean));
      if (res.success) return onSubmit(editar ? 'Guardamos los cambios de tu reseña.' : 'Gracias, tu reseña ya está publicada.');
      setError(mensajeDeError(res, 'No pudimos guardar la reseña. Inténtalo de nuevo.'));
    } catch (err) {
      setError(err.message);
    }
    return setEnviando(false);
  }

  return (
    <Dialogo titulo={editar ? 'Edita tu reseña' : '¿Cómo te fue?'} onCerrar={onClose} bloqueado={enviando} ancho="460px">
      <form onSubmit={enviar} style={{ display: 'grid', gap: 18 }}>
        <div>
          <fieldset className={s.estrellas}>
            <legend>{reserva.estacionamiento?.nombre}</legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className={`${s.estrella} ${n <= nota ? s.estrellaPuesta : ''}`}>
                <input type="radio" name="nota" value={n} checked={nota === n} onChange={() => setNota(n)} aria-label={`${n} de 5, ${SIGNIFICADO[n].toLowerCase()}`} />
                <i className={`fa-${n <= nota ? 'solid' : 'regular'} fa-star`} aria-hidden="true"></i>
              </label>
            ))}
          </fieldset>
          <p className={s.significado} aria-hidden="true">{SIGNIFICADO[nota]}</p>
        </div>

        <div>
          <label className={ui.etiqueta} htmlFor="comentario">Comentario (opcional)</label>
          <textarea
            id="comentario"
            className={ui.campo}
            rows={4}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            maxLength={LARGO_MAXIMO}
            placeholder="¿Fue fácil de encontrar? ¿Cabía bien tu auto?"
            aria-describedby="comentario-ayuda"
          />
          <p id="comentario-ayuda" className={ui.ayuda}>Se publica con tu nombre y la inicial de tu apellido. {comentario.length}/{LARGO_MAXIMO}</p>
        </div>

        <div>
          <label className={ui.etiqueta} htmlFor="foto-resena">Foto (opcional)</label>
          <div className={s.foto}>
            <Foto src={vistaPrevia ?? reserva.review_photo_url} alt="Foto de tu reseña" />
            <input id="foto-resena" className={ui.campo} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setArchivo(e.target.files[0] ?? null)} />
          </div>
        </div>

        {error && <Aviso tipo="error">{error}</Aviso>}
        <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={enviando}>{enviando ? 'Guardando…' : editar ? 'Guardar cambios' : 'Publicar reseña'}</button>
      </form>
    </Dialogo>
  );
}
