// Crear una cuenta, ingresar y volver a donde se estaba.

jest.mock('@parkings/supabase-db', () => {
  const m = { bd: null };
  return { __m: m, getServiceSupabase: () => m.bd.servicio() };
});

import { __m } from '@parkings/supabase-db';
import { crearBd } from './apoyo/bdEnMemoria.js';
import { llamar } from './apoyo/llamar.js';
import { POST as registrar } from '../app/api/auth/signup/route.js';
import { GET as volverDelCorreo } from '../app/auth/callback/route.js';
import { destinoSeguro, leerRegistro, mensajeDeAcceso, requisitosDeClave } from '../src/lib/acceso.js';

const VALIDO = {
  email: 'Ana.Perez@Ejemplo.test ', password: 'Clave-segura-1', nombre: ' Ana ', apellido: 'Pérez  Soto', rol: 'cliente', acepta_terminos: true,
};

let bd;
beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'clave-de-prueba';
  bd = crearBd();
  __m.bd = bd;
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('datos del registro', () => {
  test('ordena los espacios y las mayúsculas', () => {
    const { datos, errores } = leerRegistro(VALIDO);
    expect(errores).toEqual({});
    expect(datos).toMatchObject({ email: 'ana.perez@ejemplo.test', nombre: 'Ana', apellido: 'Pérez Soto', telefono: null });
  });

  test.each([
    ['rol', { rol: 'admin' }],
    ['nombre', { nombre: 'A' }],
    ['apellido', { apellido: '' }],
    ['email', { email: 'ana@' }],
    ['password', { password: 'corta1!' }],
    ['telefono', { telefono: 'llámame' }],
    ['patente', { patente: 'A1' }],
    ['acepta_terminos', { acepta_terminos: 'on' }],
  ])('avisa en el campo %s', (campo, cambio) => {
    expect(Object.keys(leerRegistro({ ...VALIDO, ...cambio }).errores)).toEqual([campo]);
  });

  test.each([['Soporte', 'Técnico'], ['Parkings', 'Together'], ['El', 'Administrador']])('no deja hacerse pasar por la plataforma: %s %s', (nombre, apellido) => {
    expect(leerRegistro({ ...VALIDO, nombre, apellido }).errores.nombre).toMatch(/nombre real/);
  });

  test('dice qué le falta a la contraseña', () => {
    const faltan = (clave) => requisitosDeClave(clave).filter((r) => !r.cumple).map((r) => r.texto);
    expect(faltan('')).toHaveLength(5);
    expect(faltan('abcdefgh')).toEqual(['una mayúscula', 'un número', 'un símbolo, como ! o #']);
    expect(faltan('Abcdefg1!')).toEqual([]);
  });
});

describe('POST /api/auth/signup', () => {
  const crear = (cambios, opciones) => llamar(registrar, { cuerpo: { ...VALIDO, ...cambios }, ...opciones });

  test('crea la cuenta, el perfil y el vehículo, y guarda cuándo aceptó los términos', async () => {
    const r = await crear({ patente: 'ab cd-12', tipo_vehiculo: 'moto' });
    expect(r.status).toBe(201);
    const [cuenta] = bd.cuentas;
    expect(Date.parse(cuenta.user_metadata.terminos_aceptados)).toBeGreaterThan(Date.now() - 5000);
    expect(bd.tablas.perfiles).toEqual([expect.objectContaining({ id: cuenta.id, nombre: 'Ana Pérez Soto', rol: 'cliente', tipo_vehiculo: 'moto' })]);
    expect(bd.tablas.vehiculos).toEqual([expect.objectContaining({ user_id: cuenta.id, patente: 'ABCD12', marca: 'Motocicleta' })]);
    expect(JSON.stringify(r.datos)).not.toMatch(/Clave-segura|token/);
  });

  test('un anfitrión no queda con vehículo ni patente', async () => {
    await crear({ rol: 'arrendador', patente: 'ABCD12', empresa: 'Garajes Ltda.' });
    expect(bd.tablas.vehiculos).toEqual([]);
    expect(bd.tablas.perfiles[0]).toMatchObject({ rol: 'arrendador', empresa: 'Garajes Ltda.', tipo_vehiculo: null });
  });

  test('con un correo repetido no revela que ya existe', async () => {
    await crear();
    const r = await crear();
    expect(r.status).toBe(400);
    expect(r.datos.error).toMatch(/^No pudimos crear la cuenta con ese correo/);
    expect(bd.cuentas).toHaveLength(1);
  });

  test('rechaza lo inválido sin tocar la base, aunque el formulario no lo haya revisado', async () => {
    const r = await crear({ acepta_terminos: undefined });
    expect(r).toMatchObject({ status: 400, datos: { errores: { acepta_terminos: expect.any(String) } } });
    expect((await llamar(registrar, { cuerpo: undefined })).status).toBe(400);
    expect(bd.cuentas).toHaveLength(0);
  });

  test('limita cuántas cuentas se crean desde la misma conexión', async () => {
    const estados = [];
    for (let i = 0; i < 11; i += 1) estados.push((await crear({ email: `p${i}@ejemplo.test` }, { desde: '10.9.9.9' })).status);
    expect(estados.slice(0, 10)).toEqual(Array(10).fill(201));
    expect(estados[10]).toBe(429);
  });

  test('sin la clave de servicio lo dice, sin detalles internos', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const r = await crear();
    expect(r.status).toBe(503);
    expect(r.datos.error).not.toMatch(/SUPABASE|KEY/);
  });
});

describe('a dónde ir después de ingresar', () => {
  test.each(['/', '/dashboard', '/estacionamiento/5', '/mapa?id=5&reservar=1', '/pago/resultado?pago=0b7d1c4e-aaaa-4bbb-8ccc-000000000001', '/mensajes?c=0b7d1c4e'])('acepta %s', (ruta) => {
    expect(destinoSeguro(ruta)).toBe(ruta);
  });
  test.each([null, undefined, '', 'https://malo.test', '//malo.test', '/\\malo.test', '/\tmalo.test', '/mapa?x=https://malo.test', 'javascript:alert(1)', '/mapa#x'])('descarta %s', (ruta) => {
    expect(destinoSeguro(ruta)).toBeNull();
  });

  test('la vuelta del correo solo conserva rutas propias y avisa si el enlace venció', async () => {
    const volver = async (query) => (await llamar(volverDelCorreo, { metodo: 'GET', query })).destino;
    expect(await volver('?next=/reservas')).toBe('https://parkings.test/auth?redirectTo=%2Freservas');
    expect(await volver('?next=//malo.test')).toBe('https://parkings.test/auth?');
    expect(await volver('?error=access_denied&error_description=<b>hola</b>')).toBe('https://parkings.test/auth?aviso=enlace');
  });
});

test('los errores de Supabase llegan en español y sin detalles', () => {
  expect(mensajeDeAcceso({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe('El correo o la contraseña no coinciden.');
  expect(mensajeDeAcceso({ message: 'fetch failed' })).toMatch(/Revisa tu conexión/);
});
