'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@parkings/supabase-db';
import { api, mensajeDeError } from '../../lib/api';
import { pagarConWebpay } from '../../lib/pagarConWebpay';
import { diasDeAnticipacion } from '../../lib/planes';
import { precioReserva, validarVentanaReserva } from '../../lib/reservas';
import Dialogo from '../ui/Dialogo';
import PasoHorario, { horarioInicial } from './PasoHorario';
import PasoPlaza from './PasoPlaza';
import PasoPago from './PasoPago';
import Resultado from './Resultado';
import { borrarBorrador, guardarBorrador, leerBorrador } from './borrador';
import s from './reserva.module.css';

const PASOS = [
  { id: 'horario', nombre: 'Horario' },
  { id: 'plaza', nombre: 'Plaza' },
  { id: 'pago', nombre: 'Pago' },
];

/** Ventana de la reserva en formato ISO. "Ahora" se calcula al usarla, no al elegirla. */
function ventanaDe({ cuando, llegada, minutos }) {
  const inicio = cuando === 'ahora' ? new Date() : new Date(llegada);
  if (Number.isNaN(inicio.getTime())) return null;
  return { inicio: inicio.toISOString(), fin: new Date(inicio.getTime() + minutos * 60_000).toISOString() };
}

/**
 * Reserva de una plaza, de punta a punta: horario → plaza → pago → resultado.
 * @param {object} lugar          Estacionamiento, como lo entrega /api/mapas/search.
 * @param {Function} onCerrar
 * @param {Function} [onReservada]  Se llama con la reserva recién creada.
 */
export default function ReservarPlaza({ lugar, onCerrar, onReservada }) {
  const router = useRouter();
  const [borrador] = useState(() => leerBorrador(lugar.id));
  const [paso, setPaso] = useState(borrador ? 'plaza' : 'horario');
  const [horario, setHorario] = useState(() => borrador?.horario ?? horarioInicial(lugar));
  const [plaza, setPlaza] = useState(borrador?.plaza ?? null);
  const [dias, setDias] = useState(diasDeAnticipacion());
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState(null); // { reserva, pagada, motivo }
  const retencion = useRef(null);

  const ventana = ventanaDe(horario);
  const precio = ventana ? precioReserva(ventana.inicio, ventana.fin, lugar) : 0;

  useEffect(() => {
    borrarBorrador();
    supabase.auth.getSession().then(async ({ data }) => {
      const res = data.session && (await api.premium.estado());
      if (res?.success) setDias(diasDeAnticipacion(res.data?.plan));
    });
  }, []);

  const soltar = useCallback(() => {
    if (retencion.current) api.mapas.soltar(retencion.current);
    retencion.current = null;
  }, []);
  useEffect(() => soltar, [soltar]);

  const ir = (destino) => {
    setError(null);
    setPaso(destino);
  };

  function confirmarHorario() {
    if (!ventana) return setError('Elige la fecha y la hora de llegada.');
    const { ok, error: motivo } = validarVentanaReserva(ventana.inicio, ventana.fin);
    if (!ok) return setError(motivo);
    if (Date.parse(ventana.inicio) > Date.now() + dias * 86_400_000) {
      return setError(`Con tu plan puedes reservar hasta con ${dias} días de anticipación.`);
    }
    return ir('plaza');
  }

  /** Aparta la plaza unos minutos. Aquí se pide la cuenta: antes se puede mirar todo. */
  async function confirmarPlaza() {
    setOcupado(true);
    setError(null);
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      guardarBorrador(lugar.id, { horario, plaza });
      router.push(`/auth?redirectTo=${encodeURIComponent(`/mapa?id=${lugar.id}&reservar=1`)}`);
      return;
    }
    const res = await api.mapas.retener(lugar.id, plaza);
    setOcupado(false);
    if (!res.success) return setError(mensajeDeError(res, 'No pudimos apartar la plaza. Inténtalo de nuevo.'));
    retencion.current = res.lockId;
    return ir('pago');
  }

  async function pagar(reserva, medio) {
    setOcupado(true);
    if (medio === 'webpay') {
      const pago = await pagarConWebpay(reserva.id, Number(reserva.precio_total));
      if (pago.ok) return; // el navegador ya va camino a Webpay
      setResultado({ reserva, pagada: Boolean(pago.pagada), medio: pago.pagada ? 'webpay' : null, motivo: pago.pagada ? null : pago.error });
    } else {
      const res = await api.pagos.efectivo(reserva.id);
      setResultado({ reserva, medio: res.success ? 'efectivo' : null, motivo: res.success ? null : mensajeDeError(res, 'No pudimos dejar registrado el pago en efectivo.') });
    }
    setOcupado(false);
    ir('resultado');
  }

  async function confirmarReserva({ medio, patente }) {
    setOcupado(true);
    setError(null);
    const { inicio, fin } = ventanaDe(horario);
    const res = await api.reservas.crearReserva({
      parking_id: lugar.id,
      spot_label: plaza,
      fecha_inicio: inicio,
      fecha_fin: fin,
      patente,
    });
    if (!res.success) {
      setOcupado(false);
      if (res.status === 409) setPaso('plaza');
      setError(mensajeDeError(res, 'No pudimos crear la reserva. Inténtalo de nuevo.'));
      return;
    }
    retencion.current = null; // el servidor la suelta al crear la reserva
    const { reserva } = res;
    onReservada?.(reserva);

    const total = Number(reserva.precio_total);
    if (total === 0) {
      setResultado({ reserva, medio: 'gratis' });
      setOcupado(false);
      ir('resultado');
    } else if (total !== precio) {
      // El anfitrión cambió la tarifa mientras se reservaba: no se cobra sin preguntar.
      setResultado({ reserva, motivo: 'El anfitrión cambió la tarifa mientras reservabas. Revisa el nuevo total antes de pagar.' });
      setOcupado(false);
      ir('resultado');
    } else {
      await pagar(reserva, medio);
    }
  }

  const actual = PASOS.findIndex((p) => p.id === paso);

  return (
    <Dialogo titulo={resultado ? 'Tu reserva' : lugar.nombre} onCerrar={onCerrar} bloqueado={ocupado} foco={paso}>
      {!resultado && (
        <ol className={s.pasos}>
          {PASOS.map((p, i) => (
            <li key={p.id} className={i <= actual ? s.pasoHecho : undefined} aria-current={i === actual ? 'step' : undefined}>
              <span className={s.pasoNumero}>{i + 1}</span> {p.nombre}
            </li>
          ))}
        </ol>
      )}

      {paso === 'horario' && (
        <PasoHorario lugar={lugar} horario={horario} onCambio={setHorario} dias={dias} precio={precio} error={error} onSeguir={confirmarHorario} />
      )}
      {paso === 'plaza' && (
        <PasoPlaza lugar={lugar} ventanaDe={() => ventanaDe(horario)} plaza={plaza} onElegir={setPlaza} error={error} ocupado={ocupado} onVolver={() => ir('horario')} onSeguir={confirmarPlaza} />
      )}
      {paso === 'pago' && (
        <PasoPago lugar={lugar} ventana={ventana} plaza={plaza} precio={precio} error={error} ocupado={ocupado} onVolver={() => { soltar(); ir('plaza'); }} onSeguir={confirmarReserva} />
      )}
      {resultado && <Resultado {...resultado} lugar={lugar} ocupado={ocupado} onPagar={(medio) => pagar(resultado.reserva, medio)} onCerrar={onCerrar} />}
    </Dialogo>
  );
}
