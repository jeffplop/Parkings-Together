import { useState } from 'react';
import { subirFoto } from '../../lib/imagen';
import Aviso from '../ui/Aviso';
import Foto from '../ui/Foto';
import ui from '../ui/ui.module.css';
import s from './panel.module.css';

const MAXIMO = 10;

/** Fotos del estacionamiento. La primera es la que se ve en la búsqueda. */
export default function Fotos({ usuarioId, fotos, onCambio, onOcupado }) {
  const [subiendo, setSubiendo] = useState(0);
  const [error, setError] = useState(null);

  async function agregar(e) {
    const archivos = [...e.target.files].slice(0, MAXIMO - fotos.length);
    const sobran = e.target.files.length - archivos.length;
    e.target.value = '';
    if (archivos.length === 0) return;
    setError(sobran > 0 ? `Puedes publicar hasta ${MAXIMO} fotos. No subimos ${sobran}.` : null);
    onOcupado(true);
    for (const [i, archivo] of archivos.entries()) {
      setSubiendo(archivos.length - i);
      try {
        const direccion = await subirFoto('parking-photos', usuarioId, archivo);
        onCambio((previas) => [...previas, direccion]);
      } catch (fallo) {
        setError(fallo.message);
      }
    }
    setSubiendo(0);
    onOcupado(false);
  }

  return (
    <div className={s.campos}>
      {fotos.length > 0 && (
        <ul className={s.fotos}>
          {fotos.map((direccion, i) => (
            <li key={direccion}>
              <Foto src={direccion} alt={`Foto ${i + 1}`} respaldo={<span className={s.sinFoto}>No se pudo cargar</span>} />
              {i === 0 ? <span className={s.portada}>Portada</span> : (
                <button type="button" onClick={() => onCambio((previas) => [direccion, ...previas.filter((f) => f !== direccion)])}>Usar de portada</button>
              )}
              <button type="button" onClick={() => onCambio((previas) => previas.filter((f) => f !== direccion))}>Quitar<span className={ui.soloLector}> la foto {i + 1}</span></button>
            </li>
          ))}
        </ul>
      )}
      {fotos.length < MAXIMO && (
        <label className={`${ui.boton} ${ui.secundario} ${s.elegirFotos}`}>
          <input type="file" className={ui.soloLector} accept="image/jpeg,image/png,image/webp" multiple onChange={agregar} disabled={subiendo > 0} />
          <i className="fa-solid fa-camera" aria-hidden="true"></i> {subiendo > 0 ? `Subiendo… ${subiendo === 1 ? 'falta 1' : `faltan ${subiendo}`}` : 'Agregar fotos'}
        </label>
      )}
      <p className={ui.ayuda} role="status">La entrada, el acceso y la plaza. Evita que se vean personas, patentes o el número de tu casa.</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
