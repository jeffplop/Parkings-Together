import { mesYAnio, pesos } from '../../lib/formato';
import { ingresosPorMes, planillaDeIngresos } from '../../lib/ingresos';
import ui from '../ui/ui.module.css';
import s from './panel.module.css';

/** Descarga el detalle. La marca del principio hace que Excel lea bien los acentos. */
function descargar(contenido) {
  const url = URL.createObjectURL(new Blob([`\uFEFF${contenido}`], { type: 'text/csv;charset=utf-8' }));
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = 'ingresos-parkings-together.csv';
  enlace.click();
  URL.revokeObjectURL(url);
}

/** Lo que recibió el anfitrión, mes a mes. */
export default function Ingresos({ reservas, plan }) {
  const meses = ingresosPorMes(reservas, plan);
  const sinPago = reservas.filter((r) => r.estado === 'completada' && !r.pago && Number(r.precio_total) > 0).length;

  return (
    <section aria-labelledby="titulo-ingresos">
      <div className={s.encabezado}>
        <h2 id="titulo-ingresos">Ingresos</h2>
        {meses.length > 0 && (
          <button type="button" className={`${ui.boton} ${ui.secundario} ${ui.compacto}`} onClick={() => descargar(planillaDeIngresos(reservas, plan))}>
            <i className="fa-solid fa-download" aria-hidden="true"></i> Descargar detalle
          </button>
        )}
      </div>
      {meses.length === 0 ? (
        <p className={s.sinDatos}>Aquí verás lo que recibes cada mes, con la comisión descontada.</p>
      ) : (
        <div className={s.tablaCaja}>
          <table className={s.tabla}>
            <thead><tr><th scope="col">Mes</th><th scope="col">Reservas</th><th scope="col">Pagado</th><th scope="col">Comisión</th><th scope="col">Recibes</th></tr></thead>
            <tbody>
              {meses.map((m) => (
                <tr key={m.mes}>
                  <th scope="row">{mesYAnio(`${m.mes}-15`)}</th>
                  <td>{m.reservas}</td>
                  <td>{pesos(m.total)}</td>
                  <td>{m.comision > 0 ? `−${pesos(m.comision)}` : '$0'}</td>
                  <td>{pesos(m.recibe)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={ui.ayuda}>
        Los pagos en efectivo los recibes enteros, en persona.
        {sinPago > 0 && ` ${sinPago === 1 ? 'Una reserva terminada no tiene un pago registrado y no se suma' : `${sinPago} reservas terminadas no tienen un pago registrado y no se suman`}.`}
      </p>
    </section>
  );
}
