import { useCallback, useEffect, useRef, useState } from 'react';
import { api, mensajeDeError } from '../../lib/api';
import Aviso from '../ui/Aviso';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import s from './reserva.module.css';

const ACTUALIZAR_MS = 15_000;
const POR_PAGINA = 60;
const ESTADO = { libre: 'libre', reservada: 'reservada', retenida: 'otra persona la está eligiendo', no_disponible: 'ocupada' };

/** Plazas reales en el horario pedido. Se actualizan solas mientras la persona elige. */
export default function PasoPlaza({ lugar, ventanaDe, plaza, onElegir, error, ocupado, onVolver, onSeguir }) {
  const [plazas, setPlazas] = useState(null);
  const [fallo, setFallo] = useState(null);
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const [declara, setDeclara] = useState(false);
  const pedido = useRef(ventanaDe);

  useEffect(() => {
    pedido.current = ventanaDe;
  });

  const cargar = useCallback(async () => {
    const { inicio, fin } = pedido.current();
    const res = await api.reservas.plazas(lugar.id, inicio, fin);
    if (res.success) {
      setPlazas(res.plazas);
      setFallo(null);
      // Propone la primera libre; las accesibles solo se eligen a propósito.
      const propuesta = res.plazas.find((p) => p.estado === 'libre' && !p.pmr);
      if (propuesta) onElegir((actual) => actual ?? propuesta.etiqueta);
    } else {
      setFallo(mensajeDeError(res, 'No pudimos consultar las plazas libres.'));
    }
  }, [lugar.id, onElegir]);

  useEffect(() => {
    cargar();
    const reloj = setInterval(() => {
      if (!document.hidden) cargar();
    }, ACTUALIZAR_MS);
    return () => clearInterval(reloj);
  }, [cargar]);

  // Un rechazo del servidor significa que lo que se ve quedó atrasado.
  useEffect(() => {
    if (error) cargar();
  }, [error, cargar]);

  if (!plazas) {
    return fallo ? (
      <FalloDeCarga texto={fallo} onReintentar={cargar} />
    ) : (
      <p className={s.cargando} role="status"><i className="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i> Buscando plazas libres…</p>
    );
  }

  const libres = plazas.filter((p) => p.estado === 'libre');
  const elegida = plazas.find((p) => p.etiqueta === plaza);
  const perdida = elegida && elegida.estado !== 'libre' && !error;
  const lista = elegida?.estado === 'libre' && (!elegida.pmr || declara);

  return (
    <div className={s.paso}>
      <p role="status">
        {libres.length === 0
          ? 'No quedan plazas libres en ese horario. Prueba con otra hora.'
          : `${libres.length} de ${plazas.length} plazas libres en tu horario. Elige una.`}
      </p>

      <div className={s.plano} role="group" aria-label="Plazas del estacionamiento">
        {plazas.slice(0, visibles).map((p) => (
          <button
            key={p.etiqueta}
            type="button"
            className={`${s.plaza} ${p.pmr ? s.plazaPmr : ''}`}
            disabled={p.estado !== 'libre'}
            aria-pressed={p.etiqueta === plaza}
            aria-label={`Plaza ${p.etiqueta}${p.pmr ? ', accesible' : ''}, ${ESTADO[p.estado]}`}
            onClick={() => onElegir(p.etiqueta)}
          >
            {p.pmr && <i className="fa-solid fa-wheelchair" aria-hidden="true"></i>}
            {p.etiqueta}
          </button>
        ))}
      </div>
      {plazas.length > visibles && (
        <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => setVisibles((v) => v + POR_PAGINA)}>
          Mostrar más plazas ({plazas.length - visibles})
        </button>
      )}
      <ul className={s.leyenda} aria-hidden="true">
        <li><span className={s.muestraLibre}></span> Libre</li>
        <li><span className={s.muestraElegida}></span> La tuya</li>
        <li><span className={s.muestraTomada}></span> Tomada</li>
        {plazas.some((p) => p.pmr) && <li><i className="fa-solid fa-wheelchair"></i> Accesible</li>}
      </ul>

      {elegida?.pmr && (
        <label className={s.casilla}>
          <input type="checkbox" checked={declara} onChange={(e) => setDeclara(e.target.checked)} />
          <span>Tengo credencial de discapacidad, o transporto a alguien que la tiene, y la llevaré conmigo. Estas plazas son de uso exclusivo.</span>
        </label>
      )}
      {perdida && <Aviso tipo="atencion">La plaza {plaza} se acaba de ocupar. Elige otra.</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}

      <div className={s.botones}>
        <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={onVolver} disabled={ocupado}>Volver</button>
        <button type="button" className={`${ui.boton} ${ui.primario}`} onClick={onSeguir} disabled={!lista || ocupado}>
          {ocupado ? 'Apartando la plaza…' : plaza ? `Seguir con la ${plaza}` : 'Elige una plaza'}
        </button>
      </div>
    </div>
  );
}
