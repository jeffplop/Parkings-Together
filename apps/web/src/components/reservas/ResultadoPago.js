'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useUsuario } from '../../hooks/useUsuario';
import { api, mensajeDeError } from '../../lib/api';
import { pesos } from '../../lib/formato';
import { pagarConWebpay } from '../../lib/pagarConWebpay';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import s from './reservas.module.css';

const CADA_MS = 3_000;
const INTENTOS = 10;

const RESULTADOS = {
  consultando: { icono: 'fa-hourglass-half', color: '#60a5fa', titulo: 'Confirmando tu pago…', texto: 'Le estamos preguntando a Webpay cómo terminó.' },
  pending: { icono: 'fa-hourglass-half', color: '#fbbf24', titulo: 'Webpay todavía no responde', texto: 'Tu pago puede haberse hecho. Espera un momento y revisa de nuevo antes de volver a pagar.' },
  completed: { icono: 'fa-circle-check', color: '#34d399', titulo: 'Pago recibido', texto: 'Tu reserva está confirmada.' },
  failed: { icono: 'fa-circle-xmark', color: '#f87171', titulo: 'El pago no se hizo', texto: 'No se cobró nada. Puedes intentarlo otra vez o pagar en efectivo.' },
  expired: { icono: 'fa-clock', color: '#fbbf24', titulo: 'Se acabó el tiempo para pagar', texto: 'No se cobró nada. Puedes intentarlo otra vez.' },
  refunded: { icono: 'fa-rotate-left', color: '#2dd4bf', titulo: 'Te devolvimos este pago', texto: 'El dinero vuelve al mismo medio de pago. Cuánto demora depende de tu banco.' },
  desconocido: { icono: 'fa-circle-question', color: '#94a3b8', titulo: 'No encontramos este pago', texto: 'En Mis reservas puedes ver cuáles están pagadas.' },
  error: { icono: 'fa-plug-circle-exclamation', color: '#fbbf24', titulo: 'No pudimos revisar tu pago', texto: 'Falló la conexión. Vuelve a intentarlo.' },
};

/** Cómo terminó un pago con Webpay. El estado viene del servidor, nunca de la URL. */
export default function ResultadoPago() {
  const router = useRouter();
  const id = useSearchParams().get('pago');
  const usuario = useUsuario();
  const [estado, setEstado] = useState('consultando');
  const [pago, setPago] = useState(null); // { monto, reserva_id }
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [vuelta, setVuelta] = useState(1); // aumenta con "Revisar de nuevo"

  useEffect(() => {
    if (!id || !usuario) return undefined;
    let reloj;
    let vigente = true;
    async function preguntar(intento) {
      const res = await api.pagos.estado(id);
      if (!vigente) return;
      if (!res.success) {
        setEstado(res.status === 404 ? 'desconocido' : 'error');
        return;
      }
      setPago(res.data);
      if (res.data.estado === 'pending' && intento < INTENTOS) reloj = setTimeout(() => preguntar(intento + 1), CADA_MS);
      else setEstado(res.data.estado);
    }
    preguntar(1);
    return () => {
      vigente = false;
      clearTimeout(reloj);
    };
  }, [id, usuario, vuelta]);

  const sinSesion = usuario === null;
  const visible = RESULTADOS[id ? estado : 'desconocido'];

  async function reintentar() {
    setOcupado(true);
    const nuevo = await pagarConWebpay(pago.reserva_id, pago.monto);
    if (nuevo.ok) return;
    setOcupado(false);
    if (nuevo.pagada) setEstado('completed');
    else setError(nuevo.error);
  }

  async function pagarAlLlegar() {
    setOcupado(true);
    const res = await api.pagos.efectivo(pago.reserva_id);
    setOcupado(false);
    if (res.success) router.push('/reservas');
    else setError(mensajeDeError(res));
  }

  if (sinSesion) {
    return (
      <div className={s.centrado}>
        <div className={s.panel}>
          <div className={s.cabeza}>
            <h1>Inicia sesión para ver tu pago</h1>
            <p>Solo tú puedes ver cómo terminó.</p>
          </div>
          <Link className={`${ui.boton} ${ui.primario} ${ui.ancho}`} href={`/auth?redirectTo=${encodeURIComponent(`/pago/resultado?pago=${id}`)}`}>Iniciar sesión</Link>
        </div>
      </div>
    );
  }

  return (
    <div className={s.centrado}>
      <div className={s.panel} style={{ '--estado': visible.color }}>
        <div className={s.cabeza} role="status">
          <i className={`fa-solid ${visible.icono}`} aria-hidden="true"></i>
          <h1>{visible.titulo}</h1>
          <p>{visible.texto}</p>
          {estado === 'completed' && <p className={s.monto}>{pesos(pago.monto)}</p>}
        </div>
        {error && <Aviso tipo="error">{error}</Aviso>}

        <div className={s.apilados}>
          {(estado === 'failed' || estado === 'expired') && (
            <>
              <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={reintentar} disabled={ocupado}>{ocupado ? 'Un momento…' : `Pagar ${pesos(pago.monto)} con Webpay`}</button>
              <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={pagarAlLlegar} disabled={ocupado}>Pagar en efectivo al llegar</button>
            </>
          )}
          {(estado === 'pending' || estado === 'error') && (
            <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={() => { setEstado('consultando'); setVuelta((n) => n + 1); }}>Revisar de nuevo</button>
          )}
          {estado === 'completed' ? (
            <Link href={`/reservas?ver=${pago.reserva_id}`} className={`${ui.boton} ${ui.primario}`}>Ver comprobante</Link>
          ) : (
            <Link href="/reservas" className={`${ui.boton} ${ui.secundario}`}>Ir a Mis reservas</Link>
          )}
        </div>
        {process.env.NEXT_PUBLIC_WEBPAY_PRUEBA && estado === 'completed' && <p className={ui.ayuda}>Webpay está en modo de prueba: no se movió dinero real.</p>}
      </div>
    </div>
  );
}
