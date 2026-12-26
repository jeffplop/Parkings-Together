'use client';
import { useState } from 'react';
import Link from 'next/link';
import { splitAmount } from '../../lib/fees';
import { pesos } from '../../lib/formato';
import Deslizador from '../ui/Deslizador';
import ui from '../ui/ui.module.css';
import s from './inicio.module.css';

const SEMANAS_POR_MES = 52 / 12;

/** Lo que recibiría un anfitrión, con la misma comisión que se cobra de verdad. */
export default function Ganancias() {
  const [horas, setHoras] = useState(10);
  const [precio, setPrecio] = useState(1500);
  const { ownerPayout, feePct } = splitAmount(horas * precio * SEMANAS_POR_MES);

  return (
    <div className={s.ganancias}>
      <Deslizador etiqueta="Horas arrendadas a la semana" valor={horas} texto={`${horas} h`} onCambio={setHoras} min={1} max={60} />
      <Deslizador etiqueta="Precio por hora" valor={precio} texto={pesos(precio)} onCambio={setPrecio} min={500} max={5000} step={100} />
      <p role="status">Recibirías cerca de <strong>{pesos(Math.round(ownerPayout / 1000) * 1000)}</strong> al mes</p>
      <p className={ui.ayuda}>Ya descontamos la comisión de {feePct}%. Cuánto se arrienda depende de tu zona: es un cálculo, no una promesa.</p>
      <Link href="/dashboard?publicar=1" className={`${ui.boton} ${ui.primario} ${ui.ancho}`}>Publicar mi estacionamiento</Link>
    </div>
  );
}
