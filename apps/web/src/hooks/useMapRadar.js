import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@parkings/supabase-db';
import { api, mensajeDeError } from '../lib/api';
import { distanciaKm } from '../lib/distancia';
import { aplicarCambio } from '../lib/lugares';
import { useGeolocation } from './useGeolocation';

const ESPERA_MS = 300;
/** ~100 m: suficiente para buscar, permite reutilizar respuestas y no revela el punto exacto. */
const redondear = (n) => Math.round(n * 1000) / 1000;

/**
 * Estacionamientos que se ven en el mapa.
 *
 * Hay dos puntos distintos: `ubicacion` es dónde está la persona (solo mueve su marcador)
 * y `centro` es dónde se busca. El centro sigue a la persona hasta que elige otro lugar:
 * así el mapa no salta mientras alguien lo explora.
 *
 * La búsqueda es por radio alrededor del centro o, si hay `nacional`, por filtros en todo
 * el país.
 */
export function useMapRadar() {
  const { ubicacion, fuente, pedir } = useGeolocation();
  const [elegidoPorPersona, setElegidoPorPersona] = useState(null);
  const [inicial, setInicial] = useState(null);
  const [radio, setRadio] = useState(5);
  const [nacional, setNacional] = useState(null);
  const [resultado, setResultado] = useState({ lugares: [], cargando: true, error: null });
  const [seleccionado, setSeleccionado] = useState(null);
  const [intento, setIntento] = useState(0);
  const pedidoActual = useRef(0);

  // El centro automático cambia solo cuando mejora la fuente (IP → red → GPS), no con cada
  // lectura del GPS.
  if (fuente && inicial?.fuente !== fuente) setInicial({ fuente, ...ubicacion });
  const centro = elegidoPorPersona ?? inicial;

  const zona = useRef(null);
  useEffect(() => {
    zona.current = nacional ? null : { centro, radio };
  });

  const lat = centro ? redondear(centro.lat) : null;
  const lng = centro ? redondear(centro.lng) : null;
  useEffect(() => {
    if (!nacional && lat === null) return undefined;
    const numero = ++pedidoActual.current;
    const reloj = setTimeout(async () => {
      setResultado((r) => ({ ...r, cargando: true }));
      const res = await api.mapas.buscar(nacional ?? { lat, lng, radius: radio });
      if (numero !== pedidoActual.current) return; // llegó tarde: ya se pidió otra cosa
      const fallo = !res.success || res.degraded;
      setResultado((r) =>
        fallo
          ? { ...r, cargando: false, error: mensajeDeError(res, 'No pudimos cargar los estacionamientos.') }
          : { lugares: res.data, cargando: false, error: null },
      );
    }, ESPERA_MS);
    return () => clearTimeout(reloj);
  }, [nacional, lat, lng, radio, intento]);

  // Cambios en vivo: cupos, precios y lugares nuevos. De los que se dejan de publicar solo se
  // entera su anfitrión (sql/017); los demás los pierden de vista en la siguiente búsqueda.
  useEffect(() => {
    // El aviso de un lugar nuevo no dice dónde queda (sql/017): se pide a la API.
    const agregar = async (id) => {
      const z = zona.current;
      if (!z?.centro) return;
      const { success, data: lugar } = await api.mapas.porId(id);
      if (!success || distanciaKm(z.centro.lat, z.centro.lng, lugar.lat, lugar.lng) > z.radio) return;
      setResultado((r) => (r.lugares.some((p) => p.id === id) ? r : { ...r, lugares: [...r.lugares, lugar] }));
    };
    const canal = supabase
      .channel('estacionamientos-en-vivo')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'estacionamientos' }, ({ eventType, new: fila, old }) => {
        if (eventType === 'INSERT') {
          void agregar(fila.id);
          return;
        }
        const quitar = eventType === 'DELETE' || fila.activo === false;
        const id = eventType === 'DELETE' ? old.id : fila.id;
        setSeleccionado((s) => (s?.id !== id ? s : quitar ? null : aplicarCambio(s, fila)));
        setResultado((r) => ({
          ...r,
          lugares: quitar ? r.lugares.filter((p) => p.id !== id) : r.lugares.map((p) => aplicarCambio(p, fila)),
        }));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(canal);
    };
  }, []);

  // La distancia se calcula desde el punto exacto, que no sale del navegador.
  const lugares = useMemo(
    () => (centro ? resultado.lugares.map((p) => ({ ...p, km: distanciaKm(centro.lat, centro.lng, p.lat, p.lng) })) : resultado.lugares),
    [resultado.lugares, centro],
  );

  const irA = useCallback((punto) => {
    setNacional(null);
    setElegidoPorPersona({ lat: Number(punto.lat), lng: Number(punto.lng), nombre: punto.nombre });
  }, []);

  /** Vuelve a la posición de la persona. Devuelve false si no hay permiso para usar el GPS. */
  const volverAMi = useCallback(async () => {
    const punto = await pedir();
    if (punto) irA(punto);
    return Boolean(punto);
  }, [pedir, irA]);

  /** Abre un estacionamiento por su id, esté donde esté. Devuelve el error, si lo hay. */
  const abrir = useCallback(
    async (id) => {
      const res = await api.mapas.porId(id);
      if (!res.success) return mensajeDeError(res, 'No pudimos abrir ese estacionamiento. Inténtalo de nuevo.');
      irA(res.data);
      setSeleccionado(res.data);
      return null;
    },
    [irA],
  );

  return {
    ubicacion,
    fuente,
    centro,
    radio,
    nacional,
    lugares,
    cargando: resultado.cargando,
    error: resultado.error,
    seleccionado,
    setRadio,
    setSeleccionado,
    buscarEnChile: setNacional,
    irA,
    volverAMi,
    abrir,
    reintentar: () => setIntento((n) => n + 1),
  };
}
