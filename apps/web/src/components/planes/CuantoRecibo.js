import { useState } from 'react';
import { splitAmount } from '../../lib/fees';
import { pesos } from '../../lib/formato';
import { COMISION_ANFITRION, mesesToPayback, PLANES, precioCiclo } from '../../lib/planes';
import ui from '../ui/ui.module.css';
import s from './planes.module.css';

function Deslizador({ etiqueta, valor, texto, onCambio, ...limites }) {
  return (
    <label className={s.deslizador}>
      <span>{etiqueta} <output>{texto}</output></span>
      <input type="range" value={valor} aria-valuetext={texto} onChange={(e) => onCambio(Number(e.target.value))} {...limites} />
    </label>
  );
}

/** Compara lo que recibe el anfitrión con cada plan, usando las mismas comisiones que se cobran. */
export default function CuantoRecibo({ ciclo }) {
  const [reservas, setReservas] = useState(20);
  const [valor, setValor] = useState(4000);
  const total = reservas * valor;

  const filas = PLANES.arrendador.map((plan) => {
    const mensualidad = precioCiclo(plan.precioMensual, ciclo) / (ciclo === 'anual' ? 12 : 1);
    const { platformFee } = splitAmount(total, plan.id);
    return { plan, mensualidad, comision: platformFee, recibe: total - platformFee - mensualidad };
  });
  const mejor = filas.reduce((a, b) => (b.recibe > a.recibe ? b : a));
  const plus = filas[1];
  const desde = mesesToPayback(plus.mensualidad, valor, COMISION_ANFITRION.free - COMISION_ANFITRION.plus);

  return (
    <section className={s.calculadora}>
      <h2>¿Cuánto recibes cada mes?</h2>
      <div className={s.controles}>
        <Deslizador etiqueta="Reservas al mes" valor={reservas} texto={String(reservas)} onCambio={setReservas} min={1} max={150} />
        <Deslizador etiqueta="Valor promedio de cada una" valor={valor} texto={pesos(valor)} onCambio={setValor} min={1000} max={30000} step={500} />
      </div>
      <div className={s.tablaCaja}>
        <table>
          <thead>
            <tr><th scope="col">Plan</th><th scope="col">Comisión</th><th scope="col">Mensualidad</th><th scope="col">Recibes</th></tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.plan.id} className={f === mejor ? s.mejor : undefined}>
                <th scope="row">{f.plan.nombre}</th>
                <td>−{pesos(f.comision)}</td>
                <td>{f.mensualidad > 0 ? `−${pesos(f.mensualidad)}` : '$0'}</td>
                <td>{pesos(f.recibe)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.veredicto} role="status">Con {pesos(total)} en reservas, te conviene <strong>{mejor.plan.nombre}</strong>.</p>
      <p className={ui.ayuda}>
        Con reservas de {pesos(valor)}, Arrendador Plus se paga solo desde la número {desde} del mes. El cálculo supone que te pagan con tarjeta y no incluye impuestos.
      </p>
    </section>
  );
}
