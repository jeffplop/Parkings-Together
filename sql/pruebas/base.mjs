// PostgreSQL dentro de Node, con lo mínimo de Supabase y el esquema del proyecto.

import { readFileSync } from 'node:fs';
import { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { postgis } from '@electric-sql/pglite-postgis';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');

// Una base abierta no deja terminar el proceso.
const abiertas = [];
after(() => Promise.all(abiertas.map((db) => db.close())));
const recordar = (db) => {
  abiertas.push(db);
  return db;
};

/** Base nueva con el esquema de producción, antes de cualquier corrección. */
export async function crearBase() {
  const db = recordar(await PGlite.create({ extensions: { postgis, pg_trgm, btree_gist } }));
  await db.exec('CREATE EXTENSION postgis; CREATE EXTENSION pg_trgm;');
  await db.exec(leer('supabase.sql'));
  await ejecutar(db, '000_esquema_base.sql');
  return db;
}

/** Copia con los mismos datos. Tarda 2 segundos; crear una desde cero, 12. */
export const copiar = async (db) => recordar(await db.clone());

/**
 * Ejecuta un archivo de `sql/` como lo haría el editor de Supabase. Devuelve los resultados
 * de cada sentencia. Si una falla, no queda nada aplicado.
 */
export async function ejecutar(db, archivo, rol = 'editor_sql') {
  await db.exec(`SET ROLE ${rol}; SET search_path = "$user", public, extensions`);
  try {
    return await db.exec(leer(`../${archivo}`));
  } catch (error) {
    await db.exec('ROLLBACK');
    throw error;
  } finally {
    await db.exec('RESET ROLE; RESET search_path');
  }
}

/**
 * Ejecuta una consulta como lo haría la API de Supabase con el token de esa persona.
 * @param {string|null} usuario  Id de la persona, o null sin iniciar sesión.
 */
export function como(db, usuario, sql, parametros) {
  return db.transaction(async (tx) => {
    await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [usuario ?? '']);
    await tx.exec(`SET LOCAL ROLE ${usuario ? 'authenticated' : 'anon'}`);
    return (await tx.query(sql, parametros)).rows;
  });
}

/** Ejecuta con la clave de servicio, la que usa el servidor web. */
export function servidor(db, sql, parametros) {
  return db.transaction(async (tx) => {
    await tx.exec('SET LOCAL ROLE service_role');
    return (await tx.query(sql, parametros)).rows;
  });
}

/** ¿Lo consigue esa persona? No deja cambios. */
export async function consigue(db, quien, sql) {
  const FIN = new Error('deshacer');
  let filas = 0;
  try {
    await db.transaction(async (tx) => {
      await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [quien ?? '']);
      await tx.exec(`SET LOCAL ROLE ${quien ? 'authenticated' : 'anon'}`);
      filas = (await tx.query(sql)).rows.length;
      throw FIN;
    });
  } catch (error) {
    if (error !== FIN) return false;
  }
  return filas > 0;
}
