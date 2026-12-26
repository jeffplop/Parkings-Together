'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '../../lib/api';
import { nombreDeComuna } from '../../lib/comunas-chile';
import { duracion, pesos } from '../../lib/formato';
import { costoEstadia, cuposLibres, ESTADIAS, ordenarLugares } from '../../lib/lugares';
import LandingMap from '../LandingMap';
import ui from '../ui/ui.module.css';
import s from './inicio.module.css';

const EN_LISTA = 4;

/** Estacionamientos publicados, con los más baratos para el tiempo que la persona se queda. */
export default function EnElMapa() {
  const [lugares, setLugares] = useState(null);
  const [minutos, setMinutos] = useState(120);

  useEffect(() => {
    void api.mapas.buscar({}).then((res) => setLugares(res.success ? res.data : []));
  }, []);

  const baratos = useMemo(
    () => ordenarLugares((lugares ?? []).filter((p) => cuposLibres(p) !== 0), 'precio', minutos).slice(0, EN_LISTA),
    [lugares, minutos],
  );
  const comunas = new Set(lugares?.map((p) => nombreDeComuna(p.comuna)).filter(Boolean)).size;

  return (
    <section className={s.seccion} aria-labelledby="en-el-mapa">
      <h2 id="en-el-mapa">{lugares?.length ? `${lugares.length} estacionamientos en ${comunas} comunas` : 'Compara por lo que te vas a quedar'}</h2>
      <div className={s.enElMapa}>
        <div className={s.baratos}>
          <label>
            Los más baratos para quedarte
            <select className={ui.campo} value={minutos} onChange={(e) => setMinutos(Number(e.target.value))}>
              {ESTADIAS.map((m) => <option key={m} value={m}>{duracion(m)}</option>)}
            </select>
          </label>
          {lugares === null && <p className={ui.cargando} role="status">Buscando estacionamientos…</p>}
          {lugares?.length === 0 && <p className={ui.cargando} role="status">Ahora no pudimos cargar la lista. Prueba desde el mapa.</p>}
          <ul>
            {baratos.map((p) => (
              <li key={p.id}>
                <Link href={`/estacionamiento/${p.id}`}>
                  <span><strong>{p.nombre}</strong> {p.comuna}</span>
                  <b>{pesos(costoEstadia(p, minutos))}</b>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/mapa" className={`${ui.boton} ${ui.secundario}`}>Ver todos en el mapa</Link>
        </div>
        <LandingMap lugares={lugares ?? []} />
      </div>
    </section>
  );
}
