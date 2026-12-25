import { useState } from 'react';
import { REGIONES } from '../../lib/comunas-chile';
import { textoDistancia } from '../../lib/distancia';
import { FILTROS_VACIOS } from '../../lib/lugares';
import { VEHICULOS } from '../../lib/vehiculos';
import ui from '../ui/ui.module.css';
import s from './mapa.module.css';

export const RADIOS_KM = [0.5, 1, 2, 3, 5, 10, 20, 50, 100];

function Casilla({ marcada, onCambio, children }) {
  return (
    <label className={s.casilla}>
      <input type="checkbox" checked={marcada} onChange={(e) => onCambio(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** Búsqueda por región, comuna o nombre en todo el país. */
function EnTodoChile({ onBuscar }) {
  const [region, setRegion] = useState('');
  const comunas = REGIONES.find((r) => r.id === region)?.comunas ?? [];
  return (
    <form
      className={s.nacional}
      onSubmit={(e) => {
        e.preventDefault();
        onBuscar(Object.fromEntries(new FormData(e.currentTarget)));
      }}
    >
      <h3>Buscar en todo Chile</h3>
      <label className={ui.etiqueta} htmlFor="filtro-region">Región</label>
      <select id="filtro-region" name="region" className={ui.campo} value={region} onChange={(e) => setRegion(e.target.value)}>
        <option value="">Todas</option>
        {REGIONES.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
      </select>
      {region && (
        <>
          <label className={ui.etiqueta} htmlFor="filtro-comuna">Comuna</label>
          <select key={region} id="filtro-comuna" name="comuna" className={ui.campo} defaultValue="">
            <option value="">Todas</option>
            {comunas.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </>
      )}
      <label className={ui.etiqueta} htmlFor="filtro-nombre">Nombre del estacionamiento</label>
      <input id="filtro-nombre" name="q" className={ui.campo} maxLength={80} autoComplete="off" />
      <button type="submit" className={`${ui.boton} ${ui.secundario} ${ui.ancho}`}>Buscar en todo Chile</button>
    </form>
  );
}

export default function Filtros({ filtros, onCambio, radio, onRadio, onBuscarEnChile }) {
  const cambiar = (cambios) => onCambio({ ...filtros, ...cambios });
  const activos = Object.keys(FILTROS_VACIOS).filter((k) => filtros[k] !== FILTROS_VACIOS[k]).length;

  return (
    <details className={s.filtros}>
      <summary>
        <i className="fa-solid fa-sliders" aria-hidden="true"></i> Filtros
        {activos > 0 && <span className={s.cuantos}>{activos}<span className={ui.soloLector}> activos</span></span>}
      </summary>
      <div className={s.filtrosCuerpo}>
        {radio !== null && (
          <div>
            <label className={ui.etiqueta} htmlFor="filtro-radio">Distancia máxima</label>
            <select id="filtro-radio" className={ui.campo} value={radio} onChange={(e) => onRadio(Number(e.target.value))}>
              {RADIOS_KM.map((km) => <option key={km} value={km}>{textoDistancia(km)}</option>)}
            </select>
          </div>
        )}
        <div>
          <label className={ui.etiqueta} htmlFor="filtro-vehiculo">Tu vehículo</label>
          <select id="filtro-vehiculo" className={ui.campo} value={filtros.vehiculo ?? ''} onChange={(e) => cambiar({ vehiculo: e.target.value || null })}>
            <option value="">Cualquiera</option>
            {Object.entries(VEHICULOS).map(([id, v]) => <option key={id} value={id}>{v.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className={ui.etiqueta} htmlFor="filtro-precio">Precio máximo por hora</label>
          <input
            id="filtro-precio"
            type="number"
            inputMode="numeric"
            min="0"
            step="100"
            className={ui.campo}
            value={filtros.precioMax ?? ''}
            onChange={(e) => cambiar({ precioMax: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })}
            placeholder="Sin límite"
          />
        </div>
        <Casilla marcada={filtros.pmr} onCambio={(pmr) => cambiar({ pmr })}>Accesible para movilidad reducida</Casilla>
        <Casilla marcada={filtros.disponible} onCambio={(disponible) => cambiar({ disponible })}>Con plazas libres ahora</Casilla>
        <Casilla marcada={filtros.conAnfitrion} onCambio={(conAnfitrion) => cambiar({ conAnfitrion })}>Ofrecidos por particulares</Casilla>
        {activos > 0 && (
          <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => onCambio(FILTROS_VACIOS)}>Quitar filtros</button>
        )}
        <EnTodoChile onBuscar={onBuscarEnChile} />
      </div>
    </details>
  );
}
