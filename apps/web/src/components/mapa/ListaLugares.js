import { useState } from 'react';
import { minutosAPie, textoDistancia } from '../../lib/distancia';
import { duracion, pesos } from '../../lib/formato';
import { costoEstadia, disponibilidad } from '../../lib/lugares';
import FalloDeCarga from '../ui/FalloDeCarga';
import { nota } from '../ui/Estrellas';
import ui from '../ui/ui.module.css';
import s from './mapa.module.css';

const POR_PAGINA = 25;
const ESTADIAS = [60, 120, 240, 480, 1440];
const A_PIE_KM = 2.5;

/** "a 8 min a pie" si se puede caminar; si no, la distancia. */
const cercania = (km) => (km <= A_PIE_KM ? `${minutosAPie(km)} min a pie` : `a ${textoDistancia(km)}`);

function Vacio({ hayFiltros, radio, onAmpliar, onVerTodos }) {
  return (
    <div className={s.vacio}>
      <i className="fa-solid fa-square-parking" aria-hidden="true"></i>
      <p>
        {hayFiltros
          ? 'Ningún estacionamiento de esta zona cumple con tus filtros.'
          : radio === null
            ? 'No encontramos estacionamientos con esos datos.'
            : `Todavía no hay estacionamientos a menos de ${textoDistancia(radio)} de aquí.`}
      </p>
      {onAmpliar && <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={onAmpliar}>Buscar más lejos</button>}
      <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={onVerTodos}>Ver los de todo Chile</button>
    </div>
  );
}

/** Resultados comparables: cuánto cuesta la estadía completa y cuánto hay que caminar. */
export default function ListaLugares({ lugares, total, cargando, error, onReintentar, minutos, onMinutos, orden, onOrden, onElegir, vacio, radio }) {
  const [visibles, setVisibles] = useState(POR_PAGINA);

  if (error && total === 0) return <FalloDeCarga texto={error} onReintentar={onReintentar} />;

  return (
    <>
      <div className={s.orden}>
        <label>
          <span>Me quedo</span>
          <select className={ui.campo} value={minutos} onChange={(e) => onMinutos(Number(e.target.value))}>
            {ESTADIAS.map((m) => <option key={m} value={m}>{duracion(m)}</option>)}
          </select>
        </label>
        <label>
          <span>Ordenar por</span>
          <select className={ui.campo} value={orden} onChange={(e) => onOrden(e.target.value)}>
            <option value="cercania">Más cerca</option>
            <option value="precio">Más barato</option>
            <option value="nota">Mejor nota</option>
          </select>
        </label>
      </div>

      <p className={s.conteo} role="status">
        {cargando ? 'Buscando estacionamientos…' : `${lugares.length} ${lugares.length === 1 ? 'estacionamiento' : 'estacionamientos'}${lugares.length < total ? ` de ${total}` : ''}`}
      </p>

      {!cargando && lugares.length === 0 && <Vacio hayFiltros={total > 0} radio={radio} {...vacio} />}

      <ul className={s.lista} aria-busy={cargando}>
        {lugares.slice(0, visibles).map((p) => {
          const { color, texto } = disponibilidad(p);
          const costo = costoEstadia(p, minutos);
          return (
            <li key={p.id}>
              <button type="button" className={s.tarjeta} onClick={() => onElegir(p)}>
                <span className={s.tarjetaTexto}>
                  <strong>{p.nombre}</strong>
                  <span className={s.datos}>
                    {p.km !== undefined && <span><i className={`fa-solid ${p.km <= A_PIE_KM ? 'fa-person-walking' : 'fa-route'}`} aria-hidden="true"></i> {cercania(p.km)}</span>}
                    {p.comuna && <span>{p.comuna}</span>}
                    {p.reviews_count > 0 && <span><i className="fa-solid fa-star" style={{ color: '#fbbf24' }} aria-hidden="true"></i> {nota(p.rating)}<span className={ui.soloLector}> de 5</span></span>}
                    {p.es_pmr && <span><i className="fa-solid fa-wheelchair" aria-hidden="true"></i> Accesible</span>}
                  </span>
                  <span className={s.cupos}><i className="fa-solid fa-circle" style={{ color }} aria-hidden="true"></i> {texto}</span>
                </span>
                <span className={s.costo}>
                  <strong>{costo > 0 ? pesos(costo) : 'Gratis'}</strong>
                  {costo > 0 && <small>por {duracion(minutos)}</small>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {lugares.length > visibles && (
        <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.ancho}`} onClick={() => setVisibles((v) => v + POR_PAGINA)}>Mostrar más</button>
      )}
    </>
  );
}
