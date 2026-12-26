// Crea dos cuentas para probar, una que arrienda y otra que reserva, en el proyecto de
// Supabase configurado en apps/web/.env.local.
//
//   node seed.mjs [contraseña]     Sin contraseña, inventa una y la muestra.

import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

const PRODUCCION = 'obthriistwvcutjfrksh';

dotenv.config({ path: 'apps/web/.env.local', quiet: true });
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: clave } = process.env;

function salir(motivo) {
  console.error(motivo);
  process.exit(1);
}
if (!url || !clave) salir('Faltan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY en apps/web/.env.local.');
if (url.includes(PRODUCCION)) salir('Ese es el proyecto de producción. Usa uno de pruebas (ver sql/README.md).');

const contrasena = process.argv[2] ?? randomBytes(9).toString('base64url');
const cuentas = [
  { email: 'arrendador@example.com', nombre: 'Arrendador de prueba', rol: 'arrendador' },
  { email: 'conductor@example.com', nombre: 'Conductor de prueba', rol: 'cliente' },
];

const supabase = createClient(url, clave, { auth: { persistSession: false } });
for (const { email, nombre, rol } of cuentas) {
  // El perfil lo crea la base con estos datos.
  const { error } = await supabase.auth.signUp({ email, password: contrasena, options: { data: { nombre, rol } } });
  console.log(error ? `No se creó ${email}: ${error.message}` : `Creada ${email}, contraseña ${contrasena}`);
}
