import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { api, mensajeDeError } from '../../lib/api';
import { tarifa } from '../../lib/formato';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import s from './cuenta.module.css';

/** Lugares guardados, para reservarlos sin volver a buscarlos. `maximo` muestra solo los primeros. */
export default function Favoritos({ maximo = Infinity }) {
  const [{ favoritos, fallo }, setEstado] = useState({ favoritos: null, fallo: false });
  const leer = useCallback(
    () => api.favoritos.listar().then((res) => setEstado((previo) => (res.success ? { favoritos: res.data, fallo: false } : { ...previo, fallo: true }))),
    [],
  );
  useEffect(() => {
    leer();
  }, [leer]);

  async function quitar({ id, estacionamiento_id: lugar }) {
    const res = await api.favoritos.quitar(lugar);
    if (!res.success) return toast.error(mensajeDeError(res));
    return setEstado((previo) => ({ ...previo, favoritos: previo.favoritos.filter((f) => f.id !== id) }));
  }

  if (fallo && !favoritos) return <FalloDeCarga texto="No pudimos cargar tus favoritos." onReintentar={leer} />;
  if (!favoritos) return <p className={ui.cargando} role="status">Cargando favoritos…</p>;
  if (favoritos.length === 0) return <p className={s.vacio}>Toca la estrella de un estacionamiento para guardarlo aquí.</p>;

  return (
    <ul className={s.filas}>
      {favoritos.slice(0, maximo).map((f) => {
        const lugar = f.estacionamiento ?? {};
        return (
          <li key={f.id}>
            <div>
              <strong>{lugar.activo ? <Link href={`/estacionamiento/${lugar.id}`}>{lugar.nombre}</Link> : lugar.nombre ?? 'Estacionamiento'}</strong>
              <span>{lugar.activo ? [lugar.comuna, tarifa(lugar)].filter(Boolean).join(' · ') : 'Ya no está publicado'}</span>
            </div>
            {lugar.activo && <Link href={`/mapa?id=${lugar.id}&reservar=1`} className={`${ui.boton} ${ui.primario} ${ui.compacto}`}>Reservar</Link>}
            <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => quitar(f)}>Quitar<span className={ui.soloLector}> {lugar.nombre}</span></button>
          </li>
        );
      })}
    </ul>
  );
}
