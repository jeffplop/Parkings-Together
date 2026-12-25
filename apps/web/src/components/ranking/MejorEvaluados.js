'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { api, mensajeDeError } from '../../lib/api';
import { detectarRegion, regionDe } from '../../lib/comunas-chile';
import { tarifa } from '../../lib/formato';
import { disponibilidad, filtrarLugares, FILTROS_VACIOS, mejorEvaluados } from '../../lib/lugares';
import { VEHICULOS } from '../../lib/vehiculos';
import Estrellas, { nota } from '../ui/Estrellas';
import FalloDeCarga from '../ui/FalloDeCarga';
import Foto from '../ui/Foto';
import ui from '../ui/ui.module.css';
import s from './ranking.module.css';

const POR_PAGINA = 12;

/** Cuántos lugares hay por cada valor: [['Providencia', 4], …], en orden alfabético. */
function contar(lugares, clave) {
  const cuenta = new Map();
  for (const p of lugares) if (clave(p)) cuenta.set(clave(p), (cuenta.get(clave(p)) ?? 0) + 1);
  return [...cuenta].sort(([a], [b]) => a.localeCompare(b));
}

function useLugares() {
  const [estado, setEstado] = useState({ lugares: null, error: null });
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vigente = true;
    void api.mapas.buscar({}).then((res) => {
      if (!vigente) return;
      const fallo = !res.success || res.degraded;
      setEstado(fallo ? { lugares: null, error: mensajeDeError(res, 'No pudimos cargar los estacionamientos.') } : { lugares: res.data, error: null });
    });
    return () => { vigente = false; };
  }, [vuelta]);
  return { ...estado, reintentar: () => { setEstado({ lugares: null, error: null }); setVuelta((v) => v + 1); } };
}

function Filtros({ lugares, zona, onZona, filtros, onFiltros }) {
  const [ubicando, setUbicando] = useState(false);
  const regiones = contar(lugares, (p) => regionDe(p)?.nombre);
  const comunas = contar(lugares.filter((p) => regionDe(p)?.nombre === zona.region), (p) => p.comuna);
  const hayFiltros = Boolean(zona.region) || Object.keys(FILTROS_VACIOS).some((k) => filtros[k] !== FILTROS_VACIOS[k]);

  function usarMiRegion() {
    if (!navigator.geolocation) return toast.error('Tu navegador no permite obtener la ubicación.');
    setUbicando(true);
    return navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setUbicando(false);
        const region = detectarRegion(coords.latitude, coords.longitude);
        if (region) onZona({ region: region.nombre, comuna: '' });
        else toast.error('Parece que no estás en Chile. Elige una región de la lista.');
      },
      () => {
        setUbicando(false);
        toast.error('No pudimos obtener tu ubicación. Elige tu región de la lista.');
      },
      { timeout: 8000, maximumAge: 600000 },
    );
  }

  return (
    <div className={s.filtros} role="group" aria-label="Filtros">
      <label>
        <span className={ui.etiqueta}>Región</span>
        <select className={ui.campo} value={zona.region} onChange={(e) => onZona({ region: e.target.value, comuna: '' })}>
          <option value="">Todo Chile ({lugares.length})</option>
          {regiones.map(([nombre, n]) => <option key={nombre} value={nombre}>{nombre} ({n})</option>)}
          {zona.region && !regiones.some(([nombre]) => nombre === zona.region) && <option value={zona.region}>{zona.region} (0)</option>}
        </select>
      </label>
      <label>
        <span className={ui.etiqueta}>Comuna</span>
        <select className={ui.campo} value={zona.comuna} disabled={!zona.region} onChange={(e) => onZona({ ...zona, comuna: e.target.value })}>
          <option value="">Todas</option>
          {comunas.map(([nombre, n]) => <option key={nombre} value={nombre}>{nombre} ({n})</option>)}
        </select>
      </label>
      <label>
        <span className={ui.etiqueta}>Vehículo</span>
        <select className={ui.campo} value={filtros.vehiculo ?? ''} onChange={(e) => onFiltros({ ...filtros, vehiculo: e.target.value || null })}>
          <option value="">Cualquiera</option>
          {Object.entries(VEHICULOS).map(([id, v]) => <option key={id} value={id}>{v.nombre}</option>)}
        </select>
      </label>
      <label>
        <span className={ui.etiqueta}>Precio máximo por hora</span>
        <input
          type="number" inputMode="numeric" min="0" step="100" placeholder="Sin límite" className={ui.campo}
          value={filtros.precioMax ?? ''}
          onChange={(e) => onFiltros({ ...filtros, precioMax: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })}
        />
      </label>
      <div className={s.filtrosPie}>
        <label className={s.casilla}>
          <input type="checkbox" checked={filtros.disponible} onChange={(e) => onFiltros({ ...filtros, disponible: e.target.checked })} />
          Con plazas libres ahora
        </label>
        <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={usarMiRegion} disabled={ubicando}>
          <i className="fa-solid fa-location-crosshairs" aria-hidden="true"></i> {ubicando ? 'Buscando…' : 'Usar mi región'}
        </button>
        {hayFiltros && (
          <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => { onZona({ region: '', comuna: '' }); onFiltros(FILTROS_VACIOS); }}>
            Quitar filtros
          </button>
        )}
      </div>
    </div>
  );
}

function Evaluado({ lugar, puesto }) {
  const { color, texto } = disponibilidad(lugar);
  return (
    <li className={s.evaluado}>
      <span className={s.puesto}><span className={ui.soloLector}>Puesto </span>{puesto}</span>
      <Foto src={lugar.photos?.[0]} alt="" className={s.foto} respaldo={<span className={s.sinFoto}><i className="fa-solid fa-square-parking" aria-hidden="true"></i></span>} />
      <div className={s.info}>
        <h2><Link href={`/estacionamiento/${lugar.id}`}>{lugar.nombre}</Link></h2>
        <p>{[lugar.comuna, tarifa(lugar)].filter(Boolean).join(' · ')}</p>
        <p><i className="fa-solid fa-circle" style={{ color }} aria-hidden="true"></i> {texto}</p>
      </div>
      <p className={s.nota}>
        <strong>{nota(lugar.rating)}</strong>
        <Estrellas valor={lugar.rating} />
        <span>{lugar.reviews_count === 1 ? '1 reseña' : `${lugar.reviews_count} reseñas`}</span>
      </p>
    </li>
  );
}

/** Estacionamientos ordenados por la nota de quienes ya estacionaron ahí. */
export default function MejorEvaluados() {
  const { lugares, error, reintentar } = useLugares();
  const [zona, setZona] = useState({ region: '', comuna: '' });
  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [visibles, setVisibles] = useState(POR_PAGINA);

  const { evaluados, sinResenas } = useMemo(() => {
    const enZona = (lugares ?? []).filter((p) => (!zona.region || regionDe(p)?.nombre === zona.region) && (!zona.comuna || p.comuna === zona.comuna));
    const elegidos = filtrarLugares(enZona, filtros);
    return { evaluados: mejorEvaluados(elegidos), sinResenas: elegidos.filter((p) => !(p.reviews_count > 0)) };
  }, [lugares, zona, filtros]);

  return (
    <div className={ui.pagina}>
      <h1 className={ui.titulo}>Mejor evaluados</h1>
      <p className={ui.bajada}>
        Solo puede opinar quien reservó y ya terminó su estadía. Con pocas reseñas la nota pesa menos en el orden, para que una sola opinión no decida el primer lugar.
      </p>

      {error && <FalloDeCarga texto={error} onReintentar={reintentar} />}
      {!lugares && !error && <p className={ui.cargando} role="status">Cargando estacionamientos…</p>}
      {lugares && (
        <>
          <Filtros lugares={lugares} zona={zona} onZona={setZona} filtros={filtros} onFiltros={setFiltros} />
          <p className={s.conteo} role="status">
            {evaluados.length === 1 ? '1 estacionamiento con reseñas' : `${evaluados.length} estacionamientos con reseñas`}
            {sinResenas.length > 0 && ` y ${sinResenas.length} que todavía no ${sinResenas.length === 1 ? 'tiene' : 'tienen'}`}
          </p>

          {evaluados.length > 0 && <ol className={s.lista}>{evaluados.map((p, i) => <Evaluado key={p.id} lugar={p} puesto={i + 1} />)}</ol>}

          {evaluados.length + sinResenas.length === 0 && (
            <p className={s.vacio}>Ningún estacionamiento cumple con esos filtros. Prueba con otra zona o sube el precio máximo.</p>
          )}

          {sinResenas.length > 0 && (
            <section>
              <h2 className={s.subtitulo}>Todavía sin reseñas</h2>
              <p className={ui.bajada}>Cuando termines tu reserva en uno de estos, tu opinión será la primera.</p>
              <ul className={s.nuevos}>
                {sinResenas.slice(0, visibles).map((p) => (
                  <li key={p.id}>
                    <Link href={`/estacionamiento/${p.id}`}>
                      <strong>{p.nombre}</strong>
                      <span>{[p.comuna, tarifa(p)].filter(Boolean).join(' · ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              {sinResenas.length > visibles && (
                <button type="button" className={`${ui.boton} ${ui.secundario} ${s.mas}`} onClick={() => setVisibles((v) => v + POR_PAGINA)}>Mostrar más</button>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
