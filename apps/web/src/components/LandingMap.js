'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import s from './inicio/inicio.module.css';

const Mapa = dynamic(() => import('./Map'), { ssr: false });

/** Mapa de la portada. Leaflet y las imágenes se descargan recién cuando falta poco para verlo. */
export default function LandingMap({ lugares }) {
  const router = useRouter();
  const caja = useRef(null);
  const [cerca, setCerca] = useState(false);

  useEffect(() => {
    const vigia = new IntersectionObserver(([entrada]) => {
      if (!entrada.isIntersecting) return;
      vigia.disconnect();
      setCerca(true);
    }, { rootMargin: '400px' });
    vigia.observe(caja.current);
    return () => vigia.disconnect();
  }, []);

  return (
    <div ref={caja} className={s.mapa}>
      {cerca && lugares.length > 0 && <Mapa lugares={lugares} onElegir={(p) => router.push(`/estacionamiento/${p.id}`)} incrustado />}
    </div>
  );
}
