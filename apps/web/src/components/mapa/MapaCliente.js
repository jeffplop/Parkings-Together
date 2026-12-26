'use client';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@parkings/supabase-db';
import { useDestino } from '../../hooks/useDestino';
import { useFavoritos } from '../../hooks/useFavoritos';
import { useMapRadar } from '../../hooks/useMapRadar';
import { useUsuario } from '../../hooks/useUsuario';
import { distanciaKm } from '../../lib/distancia';
import { FILTROS_VACIOS, filtrarLugares, ordenarLugares } from '../../lib/lugares';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import BuscarDestino from './BuscarDestino';
import FichaPlaza from './FichaPlaza';
import Filtros, { RADIOS_KM } from './Filtros';
import ListaLugares from './ListaLugares';
import s from './mapa.module.css';

const Mapa = dynamic(() => import('../Map'), { ssr: false });
const ReservarPlaza = dynamic(() => import('../reserva/ReservarPlaza'), { ssr: false });

const LEYENDA = [
  ['#22c55e', 'Hay plazas'],
  ['#facc15', 'Quedan pocas'],
  ['#c81e1e', 'Lleno o casi lleno'],
];

const FUENTE = {
  ip: 'Tu ubicación es aproximada. Usa tu ubicación exacta o escribe a dónde vas.',
  ninguna: 'No sabemos dónde estás, así que te mostramos Santiago. Escribe a dónde vas.',
};

/** Lee los parámetros de la dirección aparte, para que el resto de la página sea estática. */
function LeerDireccion({ onLeer }) {
  const params = useSearchParams();
  useEffect(() => {
    onLeer({
      id: Number(params.get('id')) || null,
      reservar: params.get('reservar') === '1',
      pmr: params.get('pmr') === '1',
      destino: params.get('destino')?.trim() || null,
    });
  }, [params, onLeer]);
  return null;
}

export default function MapaCliente() {
  const radar = useMapRadar();
  const usuario = useUsuario();
  const favoritos = useFavoritos(usuario);
  const { irA, abrir, volverAMi, buscarEnChile, setSeleccionado, setRadio } = radar;
  const [aviso, setAviso] = useState(null);
  const irADestino = useCallback((punto) => { setAviso(null); irA(punto); }, [irA]);
  const destino = useDestino(irADestino);
  const { buscar } = destino;

  const [filtros, setFiltros] = useState(FILTROS_VACIOS);
  const [orden, setOrden] = useState('cercania');
  const [minutos, setMinutos] = useState(120);
  const [reservando, setReservando] = useState(false);
  const [expandido, setExpandido] = useState(false);
  const [buscandoGps, setBuscandoGps] = useState(false);
  const [vista, setVista] = useState(null); // lo que se ve después de mover el mapa a mano

  const alLeer = useCallback(
    async ({ id, reservar, pmr, destino: lugar }) => {
      if (pmr) setFiltros((f) => ({ ...f, pmr: true }));
      if (lugar) buscar(lugar);
      if (!id) return;
      const fallo = await abrir(id);
      setAviso(fallo);
      if (!fallo && reservar) setReservando(true);
    },
    [abrir, buscar],
  );

  // Quien indicó en su perfil que necesita una plaza accesible parte con ese filtro puesto.
  const usuarioId = usuario?.id;
  useEffect(() => {
    if (!usuarioId) return;
    supabase
      .from('perfiles')
      .select('requiere_pmr')
      .eq('id', usuarioId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.requiere_pmr) setFiltros((f) => ({ ...f, pmr: true }));
      });
  }, [usuarioId]);

  const visibles = useMemo(
    () => ordenarLugares(filtrarLugares(radar.lugares, filtros), orden, minutos),
    [radar.lugares, filtros, orden, minutos],
  );
  // El que llegó por enlace puede estar fuera de los resultados; la ficha usa el más fresco.
  const elegido = radar.seleccionado && (radar.lugares.find((p) => p.id === radar.seleccionado.id) ?? radar.seleccionado);
  const enMapa = useMemo(
    () => (elegido && !visibles.some((p) => p.id === elegido.id) ? [...visibles, elegido] : visibles),
    [visibles, elegido],
  );

  async function cercaDeMi() {
    setBuscandoGps(true);
    const encontrado = await volverAMi();
    setBuscandoGps(false);
    setAviso(encontrado ? null : 'No pudimos leer tu ubicación. Revisa el permiso del navegador o escribe a dónde vas.');
  }

  function elegir(lugar) {
    setSeleccionado(lugar);
    setExpandido(false);
  }

  function buscarAqui() {
    setRadio(RADIOS_KM.find((km) => km >= vista.km) ?? RADIOS_KM.at(-1));
    irADestino({ lat: vista.lat, lng: vista.lng });
  }

  function enTodoChile(donde) {
    setAviso(null);
    buscarEnChile(donde);
  }

  const radio = radar.nacional ? null : radar.radio;
  const mayor = RADIOS_KM.find((km) => km > radar.radio);
  // Corrió el mapa, o se alejó tanto que lo buscado es una parte chica de lo que se ve.
  const otraZona = vista && radar.centro && (
    distanciaKm(vista.lat, vista.lng, radar.centro.lat, radar.centro.lng) > vista.km * 0.3
    || (radio && radio < RADIOS_KM.at(-1) && vista.km > radio * 3)
  );

  return (
    <div className={`pantalla-completa ${s.pagina}`}>
      <Suspense fallback={null}>
        <LeerDireccion onLeer={alLeer} />
      </Suspense>

      <section className={`${s.panel} ${expandido ? s.panelExpandido : ''}`} aria-label="Búsqueda">
        <button type="button" className={s.asa} onClick={() => setExpandido((v) => !v)} aria-expanded={expandido}>
          <i className={`fa-solid ${expandido ? 'fa-chevron-down' : 'fa-chevron-up'}`} aria-hidden="true"></i>
          {expandido ? 'Ver más mapa' : 'Ver más detalles'}
        </button>

        {elegido ? (
          <FichaPlaza lugar={elegido} minutos={minutos} usuario={usuario} favoritos={favoritos} onCerrar={() => setSeleccionado(null)} onReservar={() => setReservando(true)} />
        ) : (
          <div className={s.busqueda}>
            <h1>Encuentra dónde estacionar</h1>
            <BuscarDestino destino={destino} onCercaDeMi={cercaDeMi} buscandoGps={buscandoGps} />
            {aviso && <Aviso tipo="error">{aviso}</Aviso>}
            {!aviso && radar.centro === null && radar.fuente === null && <p role="status">Averiguando dónde estás…</p>}
            {!aviso && !radar.centro?.nombre && !radar.nacional && FUENTE[radar.fuente] && <Aviso tipo="info">{FUENTE[radar.fuente]}</Aviso>}
            <Filtros filtros={filtros} onCambio={setFiltros} radio={radio} onRadio={setRadio} onBuscarEnChile={enTodoChile} />
            {radar.error && radar.lugares.length > 0 && <Aviso tipo="atencion">No pudimos actualizar la lista. <button type="button" className={s.enlace} onClick={radar.reintentar}>Reintentar</button></Aviso>}
            <ListaLugares
              lugares={visibles}
              total={radar.lugares.length}
              cargando={radar.cargando}
              error={radar.error}
              onReintentar={radar.reintentar}
              minutos={minutos}
              onMinutos={setMinutos}
              orden={orden}
              onOrden={setOrden}
              onElegir={elegir}
              radio={radio}
              vacio={{ onAmpliar: radio !== null && mayor ? () => setRadio(mayor) : null, onVerTodos: () => { setFiltros(FILTROS_VACIOS); enTodoChile({}); } }}
            />
          </div>
        )}
      </section>

      <div className={s.mapa}>
        <Mapa
          centro={radar.centro}
          ubicacion={radar.fuente === 'gps' || radar.fuente === 'red' ? radar.ubicacion : null}
          radio={radio}
          lugares={enMapa}
          seleccionadoId={elegido?.id ?? null}
          onElegir={elegir}
          onMover={setVista}
        />
        {otraZona && (
          <button type="button" className={`${ui.boton} ${ui.primario} ${s.buscarAqui}`} onClick={buscarAqui}>
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i> Buscar en esta zona
          </button>
        )}
        <ul className={s.leyenda} aria-label="Colores de los pines">
          {LEYENDA.map(([color, texto]) => <li key={color}><span style={{ background: color }}></span> {texto}</li>)}
        </ul>
      </div>

      {reservando && elegido && <ReservarPlaza lugar={elegido} onCerrar={() => setReservando(false)} onReservada={radar.reintentar} />}
    </div>
  );
}
