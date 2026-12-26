'use client';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster';
import { distanciaKm } from '../lib/distancia';
import { tarifa } from '../lib/formato';
import { disponibilidad } from '../lib/lugares';
import { MAP_TILES_URL, MAP_TILES_OPTIONS } from '../lib/mapTiles';
import './Map.css';

/** Cuánto después de un gesto se le atribuye el movimiento: la rueda y las teclas animan el mapa. */
const GESTO_MS = 1_000;

const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Crea un elemento con texto: nunca se arma HTML con datos de los usuarios. */
function elemento(etiqueta, clase, texto) {
  const nodo = document.createElement(etiqueta);
  nodo.className = clase;
  if (texto) nodo.textContent = texto;
  return nodo;
}

const icono = (nodo) => L.divIcon({ className: 'pt-pin-caja', html: nodo, iconSize: null });

/** Pin con el precio. El color indica los cupos, y el texto oculto lo dice en palabras. */
function iconoDeLugar(lugar, elegido) {
  const { nivel, texto } = disponibilidad(lugar);
  const pin = elemento('span', `pt-pin pt-pin-${nivel}${elegido ? ' pt-pin-elegido' : ''}`);
  if (lugar.es_pmr) pin.append(elemento('i', 'fa-solid fa-wheelchair'));
  pin.append(elemento('span', '', tarifa(lugar).replace('/h', '')));
  pin.append(elemento('span', 'pt-oculto', `${tarifa(lugar)}, ${lugar.nombre}. ${texto}.${lugar.es_pmr ? ' Accesible.' : ''}`));
  return icono(pin);
}

function iconoDeGrupo(grupo) {
  const cuantos = grupo.getChildCount();
  const nodo = elemento('span', 'pt-grupo', String(cuantos));
  nodo.append(elemento('span', 'pt-oculto', ' estacionamientos. Acercar el mapa.'));
  return icono(nodo);
}

/**
 * Mapa de estacionamientos.
 * @param {{lat,lng,nombre?}|null} centro  Punto alrededor del que se busca.
 * @param {{lat,lng}|null} ubicacion       Dónde está la persona (null si no se sabe).
 * @param {number|null} radio              Km alrededor del centro; null = todo el país.
 * @param {Function} onElegir              Recibe el estacionamiento elegido.
 * @param {Function} [onMover]             Recibe { lat, lng, km } cuando la persona mueve el mapa, y
 *                                         null cuando el mapa vuelve a encuadrar los resultados.
 * @param {boolean} [incrustado]           Dentro de una página larga: no captura la rueda ni el dedo.
 */
export default function Mapa({ centro = null, ubicacion = null, radio = null, lugares, seleccionadoId = null, onElegir, onMover, incrustado = false }) {
  const [mapa, setMapa] = useState(null);
  const grupo = useRef(null);
  const pines = useRef(new Map());
  const elegir = useEffectEvent(onElegir);
  const mover = useEffectEvent((vista) => onMover?.(vista));

  const montar = useCallback((nodo) => {
    const m = L.map(nodo, {
      zoomControl: false,
      maxZoom: MAP_TILES_OPTIONS.maxZoom, // lo exige el grupo de pines, que se agrega antes que las calles
      scrollWheelZoom: !incrustado,
      dragging: !(incrustado && L.Browser.mobile),
    }).setView([-33.4489, -70.6693], 12);
    L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(m);
    grupo.current = L.markerClusterGroup({ maxClusterRadius: 50, showCoverageOnHover: false, iconCreateFunction: iconoDeGrupo, animate: !sinMovimiento() }).addTo(m);
    pines.current = new Map();
    const tamano = new ResizeObserver(() => m.invalidateSize());
    tamano.observe(nodo);
    setMapa(m);
    return () => {
      tamano.disconnect();
      setMapa(null);
      m.remove();
    };
  }, [incrustado]);

  // Encuadra la zona de búsqueda. La primera vez parte ahí mismo, sin volar desde Santiago.
  const encuadrado = useRef(null);
  useEffect(() => {
    if (!mapa || !centro || radio === null) return undefined;
    const punto = [centro.lat, centro.lng];
    const zona = L.circle(punto, { radius: radio * 1000, color: '#60a5fa', weight: 1, dashArray: '4 6', fillColor: '#3b82f6', fillOpacity: 0.06, interactive: false }).addTo(mapa);
    mapa.flyToBounds(zona.getBounds(), { duration: 0.8, animate: encuadrado.current === mapa && !sinMovimiento() });
    encuadrado.current = mapa;
    mover(null);
    const destino = centro.nombre && L.marker(punto, { icon: icono(elemento('i', 'pt-destino fa-solid fa-location-dot')), interactive: false, keyboard: false }).addTo(mapa);
    return () => {
      zona.remove();
      if (destino) destino.remove();
    };
  }, [mapa, centro, radio]);

  // Las calles van después del encuadre: si ya se sabe qué zona mostrar, no se descargan antes las de otra.
  useEffect(() => {
    if (mapa) L.tileLayer(MAP_TILES_URL, MAP_TILES_OPTIONS).addTo(mapa);
  }, [mapa]);

  // En una búsqueda nacional encuadra los resultados.
  const ids = radio === null ? lugares.map((p) => p.id).join() : '';
  const encuadrarResultados = useEffectEvent(() => {
    mapa.fitBounds(L.latLngBounds(lugares.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 15, animate: !sinMovimiento() });
    mover(null);
  });
  useEffect(() => {
    if (mapa && ids) encuadrarResultados();
  }, [mapa, ids]);

  useEffect(() => {
    if (!mapa || !ubicacion) return undefined;
    const marca = L.marker([ubicacion.lat, ubicacion.lng], { icon: icono(elemento('span', 'pt-yo')), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(mapa);
    return () => { marca.remove(); };
  }, [mapa, ubicacion]);

  // Cambia solo los pines que cambiaron: así no parpadean ni se pierde el foco del teclado.
  useEffect(() => {
    if (!mapa) return;
    const vigentes = new Set(lugares.map((p) => p.id));
    for (const [id, { marca }] of pines.current) {
      if (vigentes.has(id)) continue;
      grupo.current.removeLayer(marca);
      pines.current.delete(id);
    }
    for (const lugar of lugares) {
      const elegido = lugar.id === seleccionadoId;
      const firma = [lugar.lat, lugar.lng, lugar.nombre, tarifa(lugar), disponibilidad(lugar).texto, disponibilidad(lugar).nivel, lugar.es_pmr, elegido].join('|');
      const previo = pines.current.get(lugar.id);
      if (previo) {
        previo.lugar = lugar;
        if (previo.firma === firma) continue;
        previo.firma = firma;
        previo.marca.setLatLng([lugar.lat, lugar.lng]).setIcon(iconoDeLugar(lugar, elegido)).setZIndexOffset(elegido ? 900 : 0);
        previo.marca.setTooltipContent(elemento('span', '', lugar.nombre));
        continue;
      }
      const pin = { lugar, firma, marca: L.marker([lugar.lat, lugar.lng], { icon: iconoDeLugar(lugar, elegido) }) };
      pin.marca
        .bindTooltip(elemento('span', '', lugar.nombre), { direction: 'top', offset: [0, -16] })
        .on('click', () => elegir(pin.lugar))
        .on('keypress', ({ originalEvent }) => {
          if (originalEvent.key !== 'Enter') return;
          originalEvent.preventDefault();
          elegir(pin.lugar);
        });
      grupo.current.addLayer(pin.marca);
      pines.current.set(lugar.id, pin);
    }
  }, [mapa, lugares, seleccionadoId]);

  // Muestra el elegido aunque esté fuera de la vista o dentro de un grupo.
  useEffect(() => {
    const pin = mapa && pines.current.get(seleccionadoId);
    if (pin) grupo.current.zoomToShowLayer(pin.marca, () => mapa.panInside(pin.marca.getLatLng(), { padding: [60, 60] }));
  }, [mapa, seleccionadoId]);

  // El mapa también se mueve solo, al elegir un pin o cambiar de destino. Cuenta lo que hace la
  // persona: arrastrar, la rueda, dos dedos, el teclado o los botones de acercar y alejar.
  useEffect(() => {
    if (!mapa) return undefined;
    const caja = mapa.getContainer();
    let ultimoGesto = 0;
    const avisar = () => {
      const c = mapa.getCenter();
      const borde = mapa.getBounds().getNorthEast();
      mover({ lat: c.lat, lng: c.lng, km: distanciaKm(c.lat, c.lng, borde.lat, borde.lng) });
    };
    const alTerminar = () => { if (Date.now() - ultimoGesto < GESTO_MS) avisar(); };
    const GESTOS = {
      wheel: () => true,
      dblclick: () => true,
      touchend: (e) => e.touches.length + e.changedTouches.length > 1, // el mapa avisa al soltar
      keydown: (e) => e.target === caja, // en un pin, Enter lo elige
      click: (e) => Boolean(e.target.closest('.leaflet-control-zoom')),
    };
    const anotar = (e) => { if (GESTOS[e.type](e)) ultimoGesto = Date.now(); };
    // En captura: los botones de Leaflet no dejan subir sus eventos.
    const opciones = { capture: true, passive: true };
    for (const tipo of Object.keys(GESTOS)) caja.addEventListener(tipo, anotar, opciones);
    mapa.on('dragend', avisar).on('moveend', alTerminar);
    return () => {
      for (const tipo of Object.keys(GESTOS)) caja.removeEventListener(tipo, anotar, opciones);
      mapa.off('dragend', avisar).off('moveend', alTerminar);
    };
  }, [mapa]);

  return <div ref={montar} className="pt-mapa" role="region" aria-label="Mapa de estacionamientos" />;
}
