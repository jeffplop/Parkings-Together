import { REGIONES } from '../../lib/comunas-chile';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import s from './mapa.module.css';

const COMUNAS = REGIONES.flatMap((r) => r.comunas);

/** "¿A dónde vas?" y "Cerca de mí". */
export default function BuscarDestino({ destino, onCercaDeMi, buscandoGps }) {
  return (
    <search className={s.destino}>
      <form onSubmit={(e) => { e.preventDefault(); destino.buscar(destino.texto); }}>
        <label className={ui.etiqueta} htmlFor="destino">¿A dónde vas?</label>
        <div className={s.campoConBoton}>
          <input
            id="destino"
            type="search"
            className={ui.campo}
            value={destino.texto}
            onChange={(e) => destino.setTexto(e.target.value)}
            placeholder="Dirección, lugar o comuna"
            list="comunas"
            maxLength={120}
            autoComplete="off"
            enterKeyHint="search"
          />
          <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={destino.buscando} aria-label="Buscar">
            <i className={`fa-solid ${destino.buscando ? 'fa-circle-notch fa-spin' : 'fa-magnifying-glass'}`} aria-hidden="true"></i>
          </button>
        </div>
        <datalist id="comunas">{COMUNAS.map((c) => <option key={c} value={c} />)}</datalist>
      </form>
      <button type="button" className={s.cercaDeMi} onClick={onCercaDeMi} disabled={buscandoGps}>
        <i className={`fa-solid ${buscandoGps ? 'fa-circle-notch fa-spin' : 'fa-location-crosshairs'}`} aria-hidden="true"></i>
        {buscandoGps ? 'Buscando tu ubicación…' : 'Usar mi ubicación'}
      </button>
      {destino.error && <Aviso tipo="error">{destino.error}</Aviso>}
      {destino.opciones.length > 0 && (
        <div className={s.opciones}>
          <p role="status">Encontramos varios lugares. ¿Cuál es?</p>
          <ul>
            {destino.opciones.map((o) => (
              <li key={`${o.lat},${o.lng}`}>
                <button type="button" onClick={() => destino.elegir(o)}>
                  <strong>{o.nombre}</strong>
                  <span>{o.detalle}</span>
                </button>
              </li>
            ))}
          </ul>
          <small>Direcciones de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></small>
        </div>
      )}
    </search>
  );
}
