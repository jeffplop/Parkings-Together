import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@parkings/supabase-db';
import { duracion, pesos, rango } from '../../lib/formato';
import { POLITICA_CANCELACION, leerPatente } from '../../lib/reservas';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import s from './reserva.module.css';

const MEDIOS = [
  { id: 'webpay', icono: 'fa-credit-card', nombre: 'Webpay', detalle: 'Débito, crédito o prepago. Pagas ahora.' },
  { id: 'efectivo', icono: 'fa-money-bill-wave', nombre: 'Efectivo al llegar', detalle: 'Le pagas al anfitrión, que antes tiene que confirmarte.' },
];

/** Resumen de lo que se contrata, con todo lo que hay que saber antes de pagar. */
export default function PasoPago({ lugar, ventana, plaza, precio, error, ocupado, onVolver, onSeguir }) {
  const [medio, setMedio] = useState('webpay');
  const [patente, setPatente] = useState('');
  const [patenteMala, setPatenteMala] = useState(false);

  // Propone la patente del vehículo principal, si la persona tiene uno guardado.
  useEffect(() => {
    supabase
      .from('vehiculos')
      .select('patente')
      .order('es_principal', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) setPatente((escrita) => escrita || data[0].patente);
      });
  }, []);

  function enviar(e) {
    e.preventDefault();
    const limpia = leerPatente(patente);
    setPatenteMala(limpia === undefined);
    if (limpia !== undefined) onSeguir({ medio, patente: limpia });
  }

  const minutos = (Date.parse(ventana.fin) - Date.parse(ventana.inicio)) / 60_000;

  return (
    <form className={s.paso} onSubmit={enviar}>
      <dl className={s.resumen}>
        <div><dt>Dónde</dt><dd>{lugar.nombre}{lugar.comuna && `, ${lugar.comuna}`}</dd></div>
        <div><dt>Cuándo</dt><dd>{rango(ventana.inicio, ventana.fin)} <small>({duracion(minutos)})</small></dd></div>
        <div><dt>Plaza</dt><dd>{plaza}</dd></div>
        <div><dt>La ofrece</dt><dd>{lugar.arrendador || 'Anfitrión de Parkings Together'}</dd></div>
        <div className={s.total}><dt>Total a pagar</dt><dd>{precio > 0 ? pesos(precio) : 'Gratis'}</dd></div>
      </dl>

      <div>
        <label className={ui.etiqueta} htmlFor="patente">Patente del vehículo (opcional)</label>
        <input
          id="patente"
          className={ui.campo}
          value={patente}
          onChange={(e) => { setPatente(e.target.value.toUpperCase()); setPatenteMala(false); }}
          maxLength={10}
          autoComplete="off"
          aria-invalid={patenteMala}
          aria-describedby="patente-ayuda"
        />
        <p id="patente-ayuda" className={ui.ayuda}>
          {patenteMala ? 'Escríbela como aparece en la placa, por ejemplo ABCD12.' : 'Solo la ve el anfitrión, para reconocerte al llegar.'}
        </p>
      </div>

      {precio > 0 && (
        <fieldset className={s.grupo}>
          <legend>¿Cómo pagas?</legend>
          {MEDIOS.map((m) => (
            <label key={m.id} className={s.medio}>
              <input type="radio" name="medio" checked={medio === m.id} onChange={() => setMedio(m.id)} />
              <i className={`fa-solid ${m.icono}`} aria-hidden="true"></i>
              <span><strong>{m.nombre}</strong><small>{m.detalle}</small></span>
            </label>
          ))}
          {medio === 'webpay' && process.env.NEXT_PUBLIC_WEBPAY_PRUEBA && (
            <Aviso tipo="atencion">Webpay está en modo de prueba: no se cobra dinero real.</Aviso>
          )}
        </fieldset>
      )}

      <Aviso tipo="info">{precio > 0 ? POLITICA_CANCELACION : 'Puedes cancelar cuando quieras desde Mis reservas.'}</Aviso>
      {error && <Aviso tipo="error">{error} <Link href="/reservas">Ver mis reservas</Link></Aviso>}

      <p className={ui.ayuda}>
        El servicio lo presta el anfitrión; Parkings Together gestiona la reserva y el pago. Al confirmar aceptas los{' '}
        <Link href="/terminos" target="_blank">Términos y condiciones</Link>.
      </p>
      <div className={s.botones}>
        <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={onVolver} disabled={ocupado}>Volver</button>
        <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={ocupado}>
          {ocupado ? 'Reservando…' : precio > 0 && medio === 'webpay' ? `Pagar ${pesos(precio)}` : 'Confirmar reserva'}
        </button>
      </div>
    </form>
  );
}
