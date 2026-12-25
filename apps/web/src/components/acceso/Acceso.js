'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useUsuario } from '../../hooks/useUsuario';
import { destinoSeguro } from '../../lib/acceso';
import Aviso from '../ui/Aviso';
import ui from '../ui/ui.module.css';
import CrearCuenta from './CrearCuenta';
import Ingresar from './Ingresar';
import Recuperar from './Recuperar';
import s from './acceso.module.css';

const MODOS = {
  ingresar: ['Ingresa a tu cuenta', Ingresar],
  registro: ['Crea tu cuenta', CrearCuenta],
  recuperar: ['Recupera tu contraseña', Recuperar],
};

/** /auth?modo=ingresar|registro|recuperar&redirectTo=/ruta */
export default function Acceso() {
  const router = useRouter();
  const params = useSearchParams();
  const usuario = useUsuario();
  const [enlaceVencido, setEnlaceVencido] = useState(false);
  const pedido = params.get('redirectTo');
  const destino = destinoSeguro(pedido);
  const modo = Object.hasOwn(MODOS, params.get('modo')) ? params.get('modo') : 'ingresar';
  const [titulo, Formulario] = MODOS[modo];

  useEffect(() => {
    if (usuario) router.replace(destino ?? (usuario.user_metadata?.rol === 'arrendador' ? '/dashboard' : '/mapa'));
  }, [usuario, destino, router]);

  // Los enlaces de los correos vuelven aquí con el error en la dirección si ya no sirven.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la dirección completa solo existe en el navegador
    if (window.location.hash.includes('error=') || params.get('aviso') === 'enlace') setEnlaceVencido(true);
  }, [params]);

  const enlace = (otro) => `/auth?${new URLSearchParams({ ...(otro !== 'ingresar' && { modo: otro }), ...(destino && { redirectTo: destino }) })}`;

  return (
    <div className={s.fondo}>
      <div className={s.tarjeta}>
        <h1 className={ui.titulo}>{titulo}</h1>
        {enlaceVencido && <Aviso tipo="atencion">Ese enlace ya se usó o venció. Ingresa con tu contraseña o pide uno nuevo.</Aviso>}
        {usuario ? <p className={ui.cargando} role="status">Entrando…</p> : <Formulario key={modo} enlace={enlace} />}
      </div>
    </div>
  );
}
