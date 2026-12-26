import { useState } from 'react';
import { api, mensajeDeError } from '../../lib/api';
import { splitAmount } from '../../lib/fees';
import { pesos } from '../../lib/formato';
import { calcTotal } from '../../lib/pricing';
import Campo from '../ui/Campo';
import ui from '../ui/ui.module.css';
import s from './panel.module.css';

const EJEMPLOS = [[60, '1 hora'], [150, '2 horas y media'], [600, '10 horas'], [1440, '1 día']];
const numero = (texto) => Number(texto) || null;

/** Tarifas, con lo que pagaría un conductor y lo que recibe el anfitrión según su plan. */
export default function Precios({ valor, onCambio, punto, plan, error }) {
  const [sugerencia, setSugerencia] = useState(null);
  const [buscando, setBuscando] = useState(false);
  const cambiar = (campo) => (e) => onCambio({ ...valor, [campo]: e.target.value });
  const tarifas = { precio_hora: numero(valor.hora), price_per_day: numero(valor.dia), price_per_minute: numero(valor.minuto) };

  async function sugerir() {
    setBuscando(true);
    const res = await api.mapas.sugerirPrecio(punto.lat, punto.lng);
    setBuscando(false);
    if (!res.success) return setSugerencia(mensajeDeError(res, 'No pudimos comparar precios ahora.'));
    onCambio({ ...valor, hora: String(res.sugerido) });
    return setSugerencia(
      res.comparables > 0
        ? `A menos de 3 km cobran entre ${pesos(res.min)} y ${pesos(res.max)} por hora (${res.comparables} ${res.comparables === 1 ? 'lugar' : 'lugares'}). Pusimos el valor del medio.`
        : 'Todavía no hay lugares cerca para comparar. Parte con este precio y ajústalo después.',
    );
  }

  const importe = { type: 'number', inputMode: 'numeric', min: 0, max: 1_000_000 };
  return (
    <div className={s.campos}>
      <div className={s.conBoton}>
        <Campo etiqueta="Precio por hora" name="precioHora" value={valor.hora} onChange={cambiar('hora')} error={error} required {...importe} />
        <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={sugerir} disabled={!punto || buscando}>{buscando ? 'Comparando…' : 'Sugerir precio'}</button>
      </div>
      <p className={ui.ayuda} role="status">{sugerencia ?? (punto ? 'Comparamos con los lugares cercanos.' : 'Marca la ubicación para poder comparar con los lugares cercanos.')}</p>
      <div className={s.par}>
        <Campo etiqueta="Precio por día (opcional)" name="pricePerDay" value={valor.dia} onChange={cambiar('dia')} ayuda="Lo máximo que se cobra por 24 horas." {...importe} />
        <Campo etiqueta="Precio por minuto (opcional)" name="pricePerMinute" value={valor.minuto} onChange={cambiar('minuto')} ayuda="Sin él, los minutos se cobran en proporción a la hora." {...importe} step="any" />
      </div>
      {tarifas.precio_hora > 0 && (
        <table className={s.tabla}>
          <caption>Así se cobraría</caption>
          <thead><tr><th scope="col">Estadía</th><th scope="col">Paga el conductor</th><th scope="col">Recibes tú</th></tr></thead>
          <tbody>
            {EJEMPLOS.map(([minutos, texto]) => {
              const { amount, ownerPayout } = splitAmount(calcTotal(0, 0, minutos, tarifas), plan);
              return <tr key={minutos}><th scope="row">{texto}</th><td>{pesos(amount)}</td><td>{pesos(ownerPayout)}</td></tr>;
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
