'use client';
import { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import { supabase } from '@parkings/supabase-db';

// Escapa texto del usuario antes de inyectarlo como HTML en los tooltips (anti-XSS).
const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default function LandingMap() {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || mapInstance.current || !mapRef.current) return;
    const L = require('leaflet');

    const map = L.map(mapRef.current, {
      zoomControl: true,
      scrollWheelZoom: false, // no secuestrar el scroll de la página
      attributionControl: false,
    }).setView([-33.4489, -70.6693], 12);
    mapInstance.current = map;

    // Basemap Esri (dark gray). No requiere key, a diferencia de CARTO.
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 19 }
    ).addTo(map);

    let cancelled = false;
    supabase
      .from('estacionamientos')
      .select('id, nombre, comuna, precio_hora, es_pmr, lat, lng')
      .eq('activo', true)
      .then(({ data }) => {
        if (cancelled || !data || !mapInstance.current) return;
        const pts = data.filter((e) => Number(e.lat) && Number(e.lng));
        setCount(pts.length);

        const markers = pts.map((e) => {
          const color = e.es_pmr ? '#3b82f6' : '#f59e0b';
          const icon = L.divIcon({
            className: 'landing-pin',
            html:
              `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);` +
              `background:${color};border:2px solid #0a1120;box-shadow:0 3px 8px rgba(0,0,0,.5);` +
              `display:flex;align-items:center;justify-content:center;">` +
              `<span style="transform:rotate(45deg);color:#0a1120;font-weight:900;font-size:13px;` +
              `font-family:Outfit,sans-serif;">P</span></div>`,
            iconSize: [30, 30],
            iconAnchor: [15, 30],
          });
          const precio = e.precio_hora
            ? `$${Number(e.precio_hora).toLocaleString('es-CL')}/h`
            : 'Precio a convenir';
          const tip =
            `<b>${esc(e.nombre) || 'Estacionamiento'}</b><br>${precio}` +
            `${e.comuna ? ' · ' + esc(e.comuna) : ''}${e.es_pmr ? ' · ♿ PMR' : ''}`;
          return L.marker([Number(e.lat), Number(e.lng)], { icon })
            .bindTooltip(tip, { direction: 'top', offset: [0, -28], className: 'landing-tip' });
        });

        markers.forEach((m) => m.addTo(map));
        if (markers.length) {
          const group = L.featureGroup(markers);
          map.fitBounds(group.getBounds().pad(0.25), { maxZoom: 14 });
        }
      });

    return () => {
      cancelled = true;
      if (mapInstance.current) {
        mapInstance.current.remove();
        mapInstance.current = null;
      }
    };
  }, []);

  return (
    <div className="landing-map-shell">
      <div ref={mapRef} className="landing-map" />
      {count > 0 && (
        <span className="landing-map-badge">
          <span className="lm-dot" /> {count} {count === 1 ? 'plaza' : 'plazas'} en el mapa ahora
        </span>
      )}
    </div>
  );
}
