'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'react-hot-toast';
import { useUsuario } from '../../hooks/useUsuario';
import { api, mensajeDeError } from '../../lib/api';
import { pesos } from '../../lib/formato';
import { FAQ, nombreDePlan, PLANES, precioCiclo } from '../../lib/planes';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import CuantoRecibo from './CuantoRecibo';
import s from './planes.module.css';

const PARA = [
  ['conductor', 'fa-car', 'Quiero estacionar'],
  ['arrendador', 'fa-square-parking', 'Quiero arrendar mi espacio'],
];

function Tarjeta({ plan, ciclo, actual, enVenta, activando, onElegir }) {
  const precio = precioCiclo(plan.precioMensual, ciclo);
  const texto = actual ? 'Tu plan actual' : activando ? 'Activando…' : precio === 0 ? 'Usar el plan gratuito' : enVenta ? 'Probar gratis' : 'Todavía no está a la venta';
  return (
    <article className={`${s.plan} ${plan.destacado ? s.destacado : ''}`}>
      <h3><i className={`fa-solid ${plan.icon}`} aria-hidden="true"></i> {plan.nombre}</h3>
      <p className={s.lema}>{plan.tagline}</p>
      <p className={s.precio}>
        <strong>{precio === 0 ? 'Gratis' : pesos(precio)}</strong>
        {precio > 0 && (ciclo === 'anual' ? ' al año' : ' al mes')}
      </p>
      <p className={s.equivale}>{precio > 0 && ciclo === 'anual' ? `Equivale a ${pesos(precio / 12)} al mes` : ' '}</p>
      <button
        type="button"
        className={`${ui.boton} ${plan.destacado && !actual ? ui.primario : ui.secundario} ${ui.ancho}`}
        disabled={actual || activando || (precio > 0 && !enVenta)}
        onClick={() => onElegir(plan)}
      >
        {texto}
      </button>
      <ul className={s.beneficios}>
        {plan.beneficios.map((b) => (
          <li key={b.txt} className={b.ok ? undefined : s.pronto}>
            <i className={`fa-solid ${b.ok ? 'fa-check' : 'fa-hourglass-half'}`} aria-hidden="true"></i>
            <span>{b.bold ? <strong>{b.txt}</strong> : b.txt}{b.note && <em> {b.note}</em>}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** @param {boolean} demostracion  Si los planes de pago se pueden probar sin cobro. */
export default function Planes({ demostracion }) {
  const router = useRouter();
  const usuario = useUsuario();
  const [audiencia, setAudiencia] = useState('conductor');
  const [ciclo, setCiclo] = useState('mensual');
  const [planActual, setPlanActual] = useState(null);
  const [activando, setActivando] = useState(null);

  useEffect(() => {
    if (!usuario) return undefined;
    let vigente = true;
    api.premium.estado().then((res) => {
      if (!vigente || !res.success) return;
      setPlanActual(res.data.plan || 'free');
      if (res.data.rol === 'arrendador') setAudiencia('arrendador');
    });
    return () => { vigente = false; };
  }, [usuario]);

  async function elegir(plan) {
    if (!usuario) return router.push('/auth?redirectTo=/premium');
    setActivando(plan.id);
    const res = await api.premium.suscribir(plan.id, ciclo);
    setActivando(null);
    if (!res.success) return toast.error(mensajeDeError(res, 'No pudimos cambiar tu plan. Inténtalo de nuevo.'));
    setPlanActual(plan.id);
    return toast.success(plan.id === 'free' ? 'Volviste al plan gratuito' : `Activaste ${plan.nombre}`);
  }

  const planes = PLANES[audiencia];
  // Hay un solo plan por cuenta: quien arrienda y además conduce tiene que elegir.
  const reemplaza = planActual && planActual !== 'free' && !planes.some((p) => p.id === planActual);

  return (
    <div className={`${ui.pagina} ${s.ancha}`}>
      <h1 className={ui.titulo}>Planes y comisiones</h1>
      <p className={ui.bajada}>
        Los conductores reservan gratis y pagan el precio publicado. Los anfitriones publican sin costo fijo: descontamos una comisión solo cuando alguien reserva.
      </p>

      <div className={ui.pestanas}>
        {PARA.map(([id, icono, texto]) => (
          <button key={id} type="button" className={ui.pestana} aria-pressed={audiencia === id} onClick={() => setAudiencia(id)}>
            <i className={`fa-solid ${icono}`} aria-hidden="true"></i> {texto}
          </button>
        ))}
      </div>

      <fieldset className={s.ciclo}>
        <legend className={ui.soloLector}>Forma de pago</legend>
        <label><input type="radio" name="ciclo" checked={ciclo === 'mensual'} onChange={() => setCiclo('mensual')} /> Pago mensual</label>
        <label><input type="radio" name="ciclo" checked={ciclo === 'anual'} onChange={() => setCiclo('anual')} /> Pago anual <span>2 meses gratis</span></label>
      </fieldset>

      {demostracion && <Aviso tipo="info">Los planes de pago están en demostración: puedes activarlos y probarlos, y no se cobra nada.</Aviso>}
      {reemplaza && <Aviso tipo="atencion">Hoy tienes {nombreDePlan(planActual)}. Tu cuenta usa un solo plan a la vez, así que si eliges uno de estos lo reemplaza.</Aviso>}

      <section className={s.planes} aria-label={audiencia === 'conductor' ? 'Planes para conductores' : 'Planes para anfitriones'}>
        {planes.map((plan) => (
          <Tarjeta key={plan.id} plan={plan} ciclo={ciclo} actual={planActual === plan.id} enVenta={demostracion} activando={activando === plan.id} onElegir={elegir} />
        ))}
      </section>

      {audiencia === 'arrendador' ? (
        <CuantoRecibo ciclo={ciclo} />
      ) : (
        <p className={s.niveles}>
          <i className="fa-solid fa-medal" aria-hidden="true"></i> Los niveles y las insignias no dependen del plan: se ganan estacionando. <Link href="/dashboard">Ver los míos en mi panel</Link>
        </p>
      )}

      <section className={s.preguntas}>
        <h2>Preguntas frecuentes</h2>
        {FAQ.map(({ q, a }) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
