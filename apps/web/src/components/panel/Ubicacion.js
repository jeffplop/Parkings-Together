import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { api, mensajeDeError } from '../../lib/api';
import { REGIONES } from '../../lib/comunas-chile';
import Aviso from '../ui/Aviso';
import Campo from '../ui/Campo';
import ui from '../ui/ui.module.css';
import s from './panel.module.css';

const MiniMap = dynamic(() => import('../MiniMap'), { ssr: false, loading: () => <div className={s.miniMapa}></div> });

const COMUNAS = REGIONES.flatMap((r) => r.comunas);
const SIN_PERMISO = 'No pudimos leer tu ubicación. Revisa el permiso del navegador o escribe la dirección.';

const posicionActual = () =>
  new Promise((resolver) => {
    if (!navigator.geolocation) return resolver(null);
    return navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolver({ lat: coords.latitude, lng: coords.longitude }),
      () => resolver(null),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  });

/**
 * Dirección, comuna y punto en el mapa.
 * @param {{ direccion:string, comuna:string, punto:{lat,lng}|null, porRevisar?:boolean }} valor
 *        `porRevisar`: cambió la dirección y la marca sigue donde estaba.
 * @param {{ direccion?:string, punto?:string }} errores
 */
export default function Ubicacion({ valor, onCambio, errores }) {
  const [buscando, setBuscando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [opciones, setOpciones] = useState([]);
  // Si la persona escribió la dirección, mover la marca no se la cambia.
  const escrita = useRef(Boolean(valor.direccion));
  const cambiar = (cambios) => onCambio((previo) => ({ ...previo, ...cambios }));

  /** Muestra el avance de `tarea` y, si devuelve un texto, lo que salió mal. */
  async function averiguar(tarea) {
    setBuscando(true);
    setAviso(null);
    setOpciones([]);
    setAviso(await tarea());
    setBuscando(false);
  }

  const usar = ({ lat, lng, comuna }) => {
    setOpciones([]);
    cambiar({ punto: { lat, lng }, porRevisar: false, ...(comuna && { comuna }) });
  };

  const buscar = () =>
    averiguar(async () => {
      const res = await api.mapas.buscarDireccion([valor.direccion, valor.comuna].filter(Boolean).join(', '));
      if (!res.success) return mensajeDeError(res, 'No pudimos buscar la dirección. Marca el punto en el mapa.');
      if (res.data.length === 0) return 'No encontramos esa dirección. Revísala o marca el punto en el mapa.';
      if (res.data.length === 1) usar(res.data[0]);
      else setOpciones(res.data);
      return null;
    });

  /** Fija el punto y, si no hay una dirección escrita, la averigua. */
  async function marcar(punto) {
    cambiar({ punto, porRevisar: false });
    if (escrita.current) return;
    const res = await api.mapas.direccionDe(punto.lat, punto.lng);
    if (res.success) cambiar({ direccion: res.data.direccion, ...(res.data.comuna && { comuna: res.data.comuna }) });
  }

  return (
    <div className={s.campos}>
      <div className={s.conBoton}>
        <Campo
          etiqueta="Dirección" name="direccion" value={valor.direccion} maxLength={200} autoComplete="street-address" placeholder="Calle y número"
          ayuda="La dirección y el punto exacto los ve quien tiene una reserva confirmada. En el mapa público aparece un punto aproximado, a menos de 100 metros."
          error={errores.direccion}
          onChange={(e) => { escrita.current = e.target.value !== ''; cambiar({ direccion: e.target.value, porRevisar: Boolean(valor.punto) }); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (valor.direccion.trim()) void buscar(); } }}
        />
        <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={buscar} disabled={buscando || !valor.direccion.trim()}>
          {buscando ? 'Buscando…' : 'Ubicar en el mapa'}
        </button>
      </div>
      {opciones.length > 0 && (
        <div className={s.opciones}>
          <p role="status">Encontramos varias. ¿Cuál es?</p>
          {opciones.map((o) => (
            <button key={`${o.lat},${o.lng}`} type="button" onClick={() => usar(o)}><strong>{o.nombre}</strong> {o.detalle}</button>
          ))}
        </div>
      )}
      {aviso && <Aviso tipo="atencion">{aviso}</Aviso>}

      <MiniMap punto={valor.punto} onElegir={(punto) => averiguar(() => marcar(punto))} />
      <div className={s.bajoMapa}>
        <p className={errores.punto ? ui.errorDeCampo : ui.ayuda} role={errores.punto ? 'alert' : undefined}>
          {errores.punto || (valor.punto ? 'Arrastra la marca hasta la entrada.' : 'Busca la dirección o toca el mapa para marcar la entrada.')}{' '}
          Direcciones de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>.
        </p>
        <button
          type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} disabled={buscando}
          onClick={() => averiguar(async () => { const punto = await posicionActual(); return punto ? marcar(punto) : SIN_PERMISO; })}
        >
          <i className="fa-solid fa-location-crosshairs" aria-hidden="true"></i> Estoy ahí ahora
        </button>
      </div>

      <Campo etiqueta="Comuna" name="comuna" value={valor.comuna} maxLength={80} list="comunas-panel" autoComplete="off" onChange={(e) => cambiar({ comuna: e.target.value })} />
      <datalist id="comunas-panel">{COMUNAS.map((c) => <option key={c} value={c} />)}</datalist>
    </div>
  );
}
