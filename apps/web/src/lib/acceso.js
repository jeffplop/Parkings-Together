// Reglas para crear una cuenta e ingresar. Las comparten los formularios y la ruta de
// registro, para que la persona vea antes de enviar lo mismo que exige el servidor.

import { leerPatente } from './reservas';

const CORREO = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const TELEFONO = /^\+?[\d\s-]{7,15}$/;
/** Nombres que harían creer que escribe alguien de la plataforma. */
const SUPLANTA = /soporte|administrador|parkings?\s*together/i;
const ROLES = ['cliente', 'arrendador'];

/** Cómo se guarda en `perfiles.tipo_vehiculo`, y la marca provisoria del vehículo. */
export const TIPOS_DE_VEHICULO = Object.freeze({ auto: 'Automóvil', moto: 'Motocicleta', bicicleta: 'Bicicleta', scooter: 'Scooter' });

const REQUISITOS = [
  ['8 caracteres', /.{8,}/],
  ['una mayúscula', /[A-Z]/],
  ['una minúscula', /[a-z]/],
  ['un número', /\d/],
  ['un símbolo, como ! o #', /[!@#$%^&*()\-_=+[\]{};':",.<>/?`~\\|]/],
];

/** Qué cumple y qué le falta a una contraseña: [{ texto, cumple }]. */
export const requisitosDeClave = (clave) => REQUISITOS.map(([texto, regla]) => ({ texto, cumple: regla.test(clave ?? '') }));
export const claveValida = (clave) => REQUISITOS.every(([, regla]) => regla.test(clave ?? ''));
export const correoValido = (correo) => CORREO.test(correo ?? '');
export const telefonoValido = (telefono) => TELEFONO.test(telefono ?? '');

const limpio = (texto) => String(texto ?? '').trim().replace(/\s+/g, ' ');
/** Mensaje si el nombre se hace pasar por la plataforma; undefined si está bien. */
export const errorDeSuplantacion = (nombre) => (SUPLANTA.test(nombre) ? 'Usa tu nombre real: ese puede confundir a otras personas.' : undefined);
const nombreValido = (texto) => texto.length >= 2 && texto.length <= 60;

/**
 * Datos de una cuenta nueva.
 * @returns {{ datos: object, errores: Record<string, string> }}  Un mensaje por campo.
 */
export function leerRegistro(cuerpo) {
  const { email, password, nombre, apellido, rol, telefono, empresa, tipo_vehiculo, patente, acepta_terminos } = cuerpo ?? {};
  const conductor = rol === 'cliente';
  const datos = {
    email: limpio(email).toLowerCase(),
    password: String(password ?? ''),
    nombre: limpio(nombre),
    apellido: limpio(apellido),
    rol,
    telefono: limpio(telefono) || null,
    empresa: conductor ? null : limpio(empresa).slice(0, 120) || null,
    tipo_vehiculo: conductor && TIPOS_DE_VEHICULO[tipo_vehiculo] ? tipo_vehiculo : null,
    patente: conductor ? leerPatente(patente) : null,
  };

  const errores = {};
  if (!ROLES.includes(rol)) errores.rol = 'Elige qué quieres hacer.';
  if (!nombreValido(datos.nombre)) errores.nombre = 'Escribe tu nombre.';
  if (!nombreValido(datos.apellido)) errores.apellido = 'Escribe tu apellido.';
  const suplanta = errorDeSuplantacion(`${datos.nombre} ${datos.apellido}`);
  if (suplanta) errores.nombre = suplanta;
  if (!correoValido(datos.email)) errores.email = 'Escribe un correo válido.';
  if (!claveValida(datos.password)) errores.password = 'La contraseña no cumple con todo lo pedido.';
  if (datos.telefono && !telefonoValido(datos.telefono)) errores.telefono = 'Escribe el teléfono solo con números, por ejemplo +56 9 1234 5678.';
  if (datos.patente === undefined) errores.patente = 'Escribe la patente completa, sin espacios.';
  if (acepta_terminos !== true) errores.acepta_terminos = 'Para crear tu cuenta tienes que aceptar los términos.';
  return { datos, errores };
}

// Solo rutas propias. Sin esto, un enlace como /auth?redirectTo=//sitio-falso.com llevaría a
// la persona a otro sitio justo después de ingresar.
const RUTA_PROPIA = /^\/(?:[\w-]+(?:\/[\w-]+)*)?(?:\?[\w=&%-]*)?$/;

/** A dónde ir después de ingresar, o null si no se pidió nada o no es una ruta propia. */
export const destinoSeguro = (texto) => (RUTA_PROPIA.test(texto ?? '') ? texto : null);

const MENSAJES = {
  invalid_credentials: 'El correo o la contraseña no coinciden.',
  email_not_confirmed: 'Falta confirmar tu correo. Busca el mensaje que te enviamos.',
  over_request_rate_limit: 'Hiciste muchos intentos seguidos. Espera unos minutos.',
  over_email_send_rate_limit: 'Ya te enviamos varios correos. Espera unos minutos antes de pedir otro.',
  same_password: 'La contraseña nueva tiene que ser distinta de la anterior.',
  weak_password: 'Esa contraseña aparece en listas de claves filtradas. Elige otra.',
};

/** Mensaje en español para un error de Supabase Auth. */
export const mensajeDeAcceso = (error) => MENSAJES[error?.code] ?? 'No pudimos completar la operación. Revisa tu conexión e inténtalo de nuevo.';
