import { useCallback, useEffect, useState } from 'react';
import { distanciaKm } from '../lib/distancia';

const SANTIAGO = { lat: -33.4489, lng: -70.6693 };
const PRECISION_GPS_M = 80;
/** Un GPS quieto "tiembla" varios metros: por debajo de esto no hubo movimiento. */
const MOVIMIENTO_MINIMO_KM = 0.03;

/** Ubicación aproximada por la dirección IP, con dos servicios gratuitos y sin clave. */
async function ubicacionPorIp() {
  for (const url of ['https://get.geojs.io/v1/ip/geo.json', 'https://ipwho.is/']) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      const datos = await res.json();
      const punto = { lat: Number(datos.latitude), lng: Number(datos.longitude) };
      if (res.ok && Number.isFinite(punto.lat) && Number.isFinite(punto.lng)) return punto;
    } catch {
      // Se prueba con el siguiente.
    }
  }
  return null;
}

/**
 * Ubicación de la persona. Parte con una lectura rápida, la afina con el GPS y, si no hay
 * permiso, la estima por IP.
 *
 * `fuente`: null (averiguando) | 'gps' | 'red' | 'ip' | 'ninguna' (se usa Santiago).
 * `pedir()` vuelve a solicitar el GPS y devuelve el punto, o null si no hay permiso.
 */
export function useGeolocation() {
  const [estado, setEstado] = useState({ ubicacion: SANTIAGO, fuente: null });

  const recibir = useCallback(({ coords }) => {
    const punto = { lat: coords.latitude, lng: coords.longitude };
    const esGps = coords.accuracy <= PRECISION_GPS_M;
    setEstado((actual) => {
      if (actual.fuente === 'gps') {
        const seMovio = distanciaKm(actual.ubicacion.lat, actual.ubicacion.lng, punto.lat, punto.lng) > MOVIMIENTO_MINIMO_KM;
        return esGps && seMovio ? { ubicacion: punto, fuente: 'gps' } : actual;
      }
      if (actual.fuente === 'red' && !esGps) return actual;
      return { ubicacion: punto, fuente: esGps ? 'gps' : 'red' };
    });
    return punto;
  }, []);

  useEffect(() => {
    let vigente = true;
    const estimar = async () => {
      const punto = await ubicacionPorIp();
      if (!vigente) return;
      setEstado((actual) => (actual.fuente ? actual : { ubicacion: punto ?? SANTIAGO, fuente: punto ? 'ip' : 'ninguna' }));
    };
    if (!navigator.geolocation) {
      void estimar();
      return () => { vigente = false; };
    }
    navigator.geolocation.getCurrentPosition(recibir, estimar, { enableHighAccuracy: false, timeout: 4000, maximumAge: 30_000 });
    const seguimiento = navigator.geolocation.watchPosition(recibir, () => {}, { enableHighAccuracy: true, timeout: 15_000 });
    return () => {
      vigente = false;
      navigator.geolocation.clearWatch(seguimiento);
    };
  }, [recibir]);

  const pedir = useCallback(
    () =>
      new Promise((resolver) => {
        if (!navigator.geolocation) return resolver(null);
        return navigator.geolocation.getCurrentPosition((p) => resolver(recibir(p)), () => resolver(null), {
          enableHighAccuracy: true,
          timeout: 10_000,
        });
      }),
    [recibir],
  );

  return { ...estado, pedir };
}
