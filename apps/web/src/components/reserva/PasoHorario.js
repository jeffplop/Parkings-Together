import { useAhora } from '../../hooks/useAhora';
import { calcBreakdown } from '../../lib/pricing';
import { duracion, fechaHora, hora, paraCampoFecha, pesos } from '../../lib/formato';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import s from './reserva.module.css';

const DIA = 1440;
const MAXIMO = 31 * DIA;

/** De cuánto en cuánto tiene sentido alargar la reserva: por debajo de eso se paga igual. */
function saltoDe({ price_per_minute, precio_hora, price_per_day }) {
  if (price_per_minute) return 15;
  if (precio_hora) return 60;
  return price_per_day ? DIA : 30;
}

function atajosDe(lugar) {
  const salto = saltoDe(lugar);
  return [30, 60, 120, 240, 480, DIA, 7 * DIA].filter((m) => m % salto === 0);
}

export const horarioInicial = (lugar) => ({ cuando: 'ahora', llegada: '', minutos: Math.max(60, saltoDe(lugar)) });

/** Próximo cuarto de hora, para proponer algo razonable al elegir fecha. */
function proximoCuarto() {
  const f = new Date(Date.now() + 30 * 60_000);
  f.setMinutes(Math.ceil(f.getMinutes() / 15) * 15, 0, 0);
  return paraCampoFecha(f);
}

export default function PasoHorario({ lugar, horario, onCambio, dias, precio, error, onSeguir }) {
  const { cuando, llegada, minutos } = horario;
  const ahora = useAhora();
  const salto = saltoDe(lugar);
  const cambiar = (cambios) => onCambio({ ...horario, ...cambios });
  const ajustar = (delta) => cambiar({ minutos: Math.min(MAXIMO, Math.max(salto, minutos + delta)) });
  const inicio = cuando === 'ahora' ? ahora : Date.parse(llegada);
  const salida = Number.isNaN(inicio) ? null : new Date(inicio + minutos * 60_000);
  const lineas = calcBreakdown(0, 0, minutos, lugar);

  return (
    <form className={s.paso} onSubmit={(e) => { e.preventDefault(); onSeguir(); }}>
      <fieldset className={s.grupo}>
        <legend>¿Cuándo llegas?</legend>
        <div className={s.opciones}>
          <label className={s.opcion}>
            <input type="radio" name="cuando" checked={cuando === 'ahora'} onChange={() => cambiar({ cuando: 'ahora' })} />
            <span><i className="fa-solid fa-bolt" aria-hidden="true"></i> Ahora</span>
          </label>
          <label className={s.opcion}>
            <input type="radio" name="cuando" checked={cuando === 'despues'} onChange={() => cambiar({ cuando: 'despues', llegada: llegada || proximoCuarto() })} />
            <span><i className="fa-solid fa-calendar" aria-hidden="true"></i> Otra fecha</span>
          </label>
        </div>
        {cuando === 'despues' && (
          <div>
            <label className={ui.etiqueta} htmlFor="llegada">Día y hora de llegada</label>
            <input
              id="llegada"
              type="datetime-local"
              className={ui.campo}
              value={llegada}
              min={paraCampoFecha(ahora)}
              max={paraCampoFecha(ahora + dias * 86_400_000)}
              onChange={(e) => cambiar({ llegada: e.target.value })}
              required
            />
            <p className={ui.ayuda}>
              Puedes reservar hasta con {dias} días de anticipación{dias < 30 && <>; con <a href="/premium">Conductor Pro</a>, hasta 30</>}.
            </p>
          </div>
        )}
      </fieldset>

      <fieldset className={s.grupo}>
        <legend>¿Cuánto tiempo te quedas?</legend>
        <div className={s.atajos}>
          {atajosDe(lugar).map((m) => (
            <button key={m} type="button" className={s.atajo} aria-pressed={minutos === m} onClick={() => cambiar({ minutos: m })}>
              {duracion(m)}
            </button>
          ))}
        </div>
        <div className={s.ajuste}>
          <button type="button" onClick={() => ajustar(-salto)} disabled={minutos <= salto} aria-label={`Quitar ${duracion(salto)}`}>
            <i className="fa-solid fa-minus" aria-hidden="true"></i>
          </button>
          <output aria-live="polite">
            <strong>{duracion(minutos)}</strong>
            {salida && <span>Sales {salida.toDateString() === new Date(ahora).toDateString() ? `a las ${hora(salida)}` : fechaHora(salida)}</span>}
          </output>
          <button type="button" onClick={() => ajustar(salto)} disabled={minutos >= MAXIMO} aria-label={`Agregar ${duracion(salto)}`}>
            <i className="fa-solid fa-plus" aria-hidden="true"></i>
          </button>
        </div>
      </fieldset>

      <dl className={s.cuenta}>
        {lineas.map((l) => (
          <div key={l.label}><dt>{l.label} <small>{l.rate}</small></dt><dd>{pesos(l.sub)}</dd></div>
        ))}
        <div className={s.total}><dt>Total</dt><dd>{precio > 0 ? pesos(precio) : 'Gratis'}</dd></div>
      </dl>

      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="submit" className={`${ui.boton} ${ui.primario} ${ui.ancho}`}>
        Ver plazas libres <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
      </button>
    </form>
  );
}
