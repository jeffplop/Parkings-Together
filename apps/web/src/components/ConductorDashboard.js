'use client';
import Link from 'next/link';
import { useAhora } from '../hooks/useAhora';
import { useReservas } from '../hooks/useReservas';
import { useVehiculos } from '../hooks/useVehiculos';
import { separarReservas } from '../lib/estadosReserva';
import { mesYAnio, pesos } from '../lib/formato';
import { estaPagada } from '../lib/ingresos';
import { logrosDe } from '../lib/logros';
import { nombreDePlan } from '../lib/planes';
import Favoritos from './cuenta/Favoritos';
import AccionesConductor from './reservas/AccionesConductor';
import TarjetaReserva from './reservas/TarjetaReserva';
import FalloDeCarga from './ui/FalloDeCarga';
import ui from './ui/ui.module.css';
import s from './panel/panel.module.css';

function Proxima({ reservas, ahora, usuario, recargar }) {
  const [proxima, ...otras] = separarReservas(reservas, ahora).vigentes;
  return (
    <section aria-labelledby="titulo-proxima">
      <div className={s.encabezado}>
        <h2 id="titulo-proxima">Tu próxima reserva</h2>
        <Link href="/reservas">{otras.length > 0 ? `Ver ${otras.length} más` : 'Ver mis reservas'}</Link>
      </div>
      {proxima ? (
        <TarjetaReserva reserva={proxima} ahora={ahora} destacada><AccionesConductor reserva={proxima} ahora={ahora} usuario={usuario} onCambio={recargar} /></TarjetaReserva>
      ) : (
        <div className={s.empezar}>
          <p>No tienes reservas próximas.</p>
          <Link href="/mapa" className={`${ui.boton} ${ui.primario}`}>Buscar estacionamiento</Link>
        </div>
      )}
    </section>
  );
}

function Nivel({ reservas }) {
  const { actual, siguiente, faltan, insignias } = logrosDe(reservas);
  const hechas = siguiente ? siguiente.min - faltan - actual.min : 1;
  return (
    <section aria-labelledby="titulo-nivel" className={s.tarjeta}>
      <h2 id="titulo-nivel"><i className={`fa-solid ${actual.icon}`} style={{ color: actual.color }} aria-hidden="true"></i> {actual.label}</h2>
      <progress value={hechas} max={siguiente ? siguiente.min - actual.min : 1} aria-label="Avance al siguiente nivel"></progress>
      <p>{siguiente ? `Te ${faltan === 1 ? 'falta 1 reserva' : `faltan ${faltan} reservas`} para ser ${siguiente.label}.` : 'Llegaste al nivel más alto.'}</p>
      <ul className={s.insignias}>
        {insignias.map((i) => (
          <li key={i.id} className={i.ganada ? s.ganada : undefined}>
            <i className={`fa-solid ${i.icon}`} aria-hidden="true"></i>
            <strong>{i.label}</strong>
            <span>{i.desc}{i.ganada && <span className={ui.soloLector}>. Ganada</span>}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Gasto({ reservas, ahora }) {
  const pagadas = reservas.filter(estaPagada);
  const mes = mesYAnio(ahora);
  const suma = (lista) => lista.reduce((total, r) => total + Number(r.precio_total), 0);
  return (
    <section aria-labelledby="titulo-gasto" className={s.tarjeta}>
      <h2 id="titulo-gasto">Lo que has pagado</h2>
      <dl className={s.cifras}>
        <div><dt>{mes}</dt><dd>{pesos(suma(pagadas.filter((r) => mesYAnio(r.fecha_inicio) === mes)))}</dd></div>
        <div><dt>En total</dt><dd>{pesos(suma(pagadas))}</dd></div>
        <div><dt>Promedio</dt><dd>{pesos(pagadas.length > 0 ? suma(pagadas) / pagadas.length : 0)}</dd></div>
      </dl>
    </section>
  );
}

function MisVehiculos({ usuarioId }) {
  const { vehiculos } = useVehiculos(usuarioId);
  return (
    <section aria-labelledby="titulo-vehiculos" className={s.tarjeta}>
      <div className={s.encabezado}>
        <h2 id="titulo-vehiculos">Mis vehículos</h2>
        <Link href="/profile?tab=vehiculos">Administrar</Link>
      </div>
      {vehiculos?.length === 0 && <p>Agrega tu patente y la completamos sola al reservar.</p>}
      <ul className={s.patentes}>{vehiculos?.map((v) => <li key={v.id}><strong>{v.patente}</strong> {v.marca} {v.modelo}</li>)}</ul>
    </section>
  );
}

/** Panel de quien estaciona: su próxima reserva, su nivel, lo que gasta y lo que guardó. */
export default function ConductorDashboard({ usuario, perfil }) {
  const ahora = useAhora();
  const { reservas, error, recargar } = useReservas(usuario.id, 'conductor');

  if (error && !reservas) return <FalloDeCarga texto="No pudimos cargar tus reservas." onReintentar={recargar} />;
  if (!reservas) return <p className={ui.cargando} role="status">Cargando tus reservas…</p>;

  return (
    <div className={s.secciones}>
      <Proxima reservas={reservas} ahora={ahora} usuario={usuario} recargar={recargar} />
      <div className={s.columnas}>
        <Nivel reservas={reservas} />
        <div>
          <Gasto reservas={reservas} ahora={ahora} />
          <MisVehiculos usuarioId={usuario.id} />
          <section className={s.tarjeta}>
            <div className={s.encabezado}><h2>{nombreDePlan(perfil.plan)}</h2><Link href="/premium">Ver planes</Link></div>
          </section>
        </div>
      </div>
      <section aria-labelledby="titulo-favoritos">
        <div className={s.encabezado}><h2 id="titulo-favoritos">Favoritos</h2><Link href="/profile?tab=favoritos">Ver todos</Link></div>
        <Favoritos maximo={3} />
      </section>
    </div>
  );
}
