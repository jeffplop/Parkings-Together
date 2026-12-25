'use client';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MAP_TILES_OPTIONS, MAP_TILES_URL } from '../lib/mapTiles';
import s from './panel/panel.module.css';

const SANTIAGO = { lat: -33.4489, lng: -70.6693 };
const PIN = L.divIcon({ className: s.pin, iconSize: [26, 26], iconAnchor: [13, 13] });

/**
 * Mapa chico para marcar un punto: se toca el mapa o se arrastra la marca.
 * @param {{lat:number, lng:number}|null} punto
 * @param {Function} onElegir  Recibe { lat, lng }.
 */
export default function MiniMap({ punto, onElegir }) {
  const caja = useRef(null);
  const mapa = useRef(null);
  const marca = useRef(null);
  const alElegir = useRef(onElegir);

  useEffect(() => {
    alElegir.current = onElegir;
  }, [onElegir]);

  useEffect(() => {
    const m = L.map(caja.current).setView(SANTIAGO, 12);
    L.tileLayer(MAP_TILES_URL, MAP_TILES_OPTIONS).addTo(m);
    m.on('click', (e) => alElegir.current({ lat: e.latlng.lat, lng: e.latlng.lng }));
    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
      marca.current = null;
    };
  }, []);

  useEffect(() => {
    if (!punto) return;
    if (!marca.current) {
      marca.current = L.marker(punto, { icon: PIN, draggable: true, keyboard: false, alt: 'Ubicación elegida' }).addTo(mapa.current);
      marca.current.on('dragend', () => {
        const { lat, lng } = marca.current.getLatLng();
        alElegir.current({ lat, lng });
      });
    }
    marca.current.setLatLng(punto);
    mapa.current.setView(punto, Math.max(mapa.current.getZoom(), 16));
  }, [punto]);

  return <div ref={caja} className={s.miniMapa}></div>;
}
