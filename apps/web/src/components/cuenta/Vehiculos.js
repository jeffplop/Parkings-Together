import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { useVehiculos } from '../../hooks/useVehiculos';
import { leerPatente } from '../../lib/reservas';
import Aviso from '../ui/Aviso';
import Campo, { enfocarError } from '../ui/Campo';
import Dialogo from '../ui/Dialogo';
import FalloDeCarga from '../ui/FalloDeCarga';
import ui from '../ui/ui.module.css';
import s from './cuenta.module.css';

const SECUNDARIO = `${ui.boton} ${ui.secundario} ${ui.compacto}`;
const FALTA = { marca: 'Escribe la marca.', modelo: 'Escribe el modelo.', color: 'Escribe el color.' };

function Agregar({ agregar, patentes }) {
  const [errores, setErrores] = useState({});
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  async function enviar(e) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const campos = Object.fromEntries([...new FormData(formulario)].map(([k, v]) => [k, v.trim()]));
    const patente = leerPatente(campos.patente);
    const faltas = Object.fromEntries(Object.entries(FALTA).filter(([campo]) => !campos[campo]));
    if (!patente) faltas.patente = 'Escribe la patente completa.';
    else if (patentes.includes(patente)) faltas.patente = 'Ya agregaste esa patente.';
    setErrores(faltas);
    setError(null);
    if (Object.keys(faltas).length > 0) return enfocarError(formulario, faltas);

    setGuardando(true);
    const fallo = await agregar({ ...campos, patente });
    setGuardando(false);
    if (fallo) return setError(fallo);
    formulario.reset();
    return toast.success('Vehículo agregado.');
  }

  return (
    <form className={s.formulario} onSubmit={enviar} noValidate>
      <h2>Agregar un vehículo</h2>
      <div className={s.par}>
        <Campo etiqueta="Patente" name="patente" maxLength={10} autoCapitalize="characters" autoComplete="off" placeholder="ABCD12" error={errores.patente} required />
        <Campo etiqueta="Marca" name="marca" maxLength={40} error={errores.marca} required />
        <Campo etiqueta="Modelo" name="modelo" maxLength={40} error={errores.modelo} required />
        <Campo etiqueta="Color" name="color" maxLength={30} error={errores.color} required />
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <button type="submit" className={`${ui.boton} ${ui.primario}`} disabled={guardando}>{guardando ? 'Agregando…' : 'Agregar'}</button>
    </form>
  );
}

export default function Vehiculos({ usuarioId }) {
  const { vehiculos, fallo, recargar, agregar, quitar, hacerPrincipal } = useVehiculos(usuarioId);
  const [porQuitar, setPorQuitar] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);

  if (fallo && !vehiculos) return <FalloDeCarga texto="No pudimos cargar tus vehículos." onReintentar={recargar} />;
  if (!vehiculos) return <p className={ui.cargando} role="status">Cargando vehículos…</p>;

  async function hacer(accion) {
    setOcupado(true);
    const mensaje = await accion;
    setOcupado(false);
    setError(mensaje);
    if (!mensaje) setPorQuitar(null);
  }

  return (
    <>
      <p className={ui.bajada}>El anfitrión ve la patente para reconocer tu vehículo al llegar. Usamos la del principal al reservar.</p>
      {vehiculos.length > 0 && (
        <ul className={s.filas}>
          {vehiculos.map((v) => (
            <li key={v.id}>
              <div>
                <strong className={s.patente}>{v.patente}</strong>
                <span>{[v.marca, v.modelo, v.color].filter(Boolean).join(' · ')}</span>
              </div>
              {v.es_principal ? <span className={s.principal}>Principal</span> : (
                <button type="button" className={SECUNDARIO} disabled={ocupado} onClick={() => hacer(hacerPrincipal(v.id))}>Hacer principal</button>
              )}
              <button type="button" className={SECUNDARIO} disabled={ocupado} onClick={() => setPorQuitar(v)}>Quitar<span className={ui.soloLector}> {v.patente}</span></button>
            </li>
          ))}
        </ul>
      )}
      {error && !porQuitar && <Aviso tipo="error">{error}</Aviso>}
      <Agregar agregar={agregar} patentes={vehiculos.map((v) => v.patente)} />

      {porQuitar && (
        <Dialogo
          titulo={`¿Quitar ${porQuitar.patente}?`}
          onCerrar={() => { setPorQuitar(null); setError(null); }}
          bloqueado={ocupado}
          pie={(
            <>
              <button type="button" className={`${ui.boton} ${ui.secundario}`} onClick={() => setPorQuitar(null)} disabled={ocupado}>Volver</button>
              <button type="button" className={`${ui.boton} ${ui.peligro}`} onClick={() => hacer(quitar(porQuitar.id))} disabled={ocupado}>Quitar</button>
            </>
          )}
        >
          <p>Tus reservas hechas con esa patente no cambian.</p>
          {error && <Aviso tipo="error">{error}</Aviso>}
        </Dialogo>
      )}
    </>
  );
}
