import assert from 'node:assert/strict';
import { test } from 'node:test';
import { consigue, crearBase, ejecutar, servidor } from './base.mjs';
import { DATOS, EVA } from './datos.mjs';

// Los mismos pasos de sql/README.md para armar una base nueva.
test('018 protege la tabla de PostGIS sin perder coordenadas', async () => {
  const base = await crearBase();
  await base.exec(DATOS);
  await ejecutar(base, '011_seed_estacionamientos_v2.sql');
  await ejecutar(base, '017_reglas_en_la_base.sql');
  const vandalismo = 'DELETE FROM spatial_ref_sys WHERE srid = 4326 RETURNING srid';
  assert.equal(await consigue(base, null, vandalismo), true);

  for (let vez = 1; vez <= 2; vez += 1) { // se puede repetir
    const resultados = await ejecutar(base, '018_postgis_fuera_de_public.sql', 'postgres');
    assert.deepEqual(resultados.at(-1).rows, [{ postgis: 'extensions', con_coordenadas: 24 }]);
  }
  assert.equal(await consigue(base, null, vandalismo), false);
  assert.equal(await consigue(base, EVA, 'SELECT coordenadas FROM estacionamientos'), false);

  await servidor(base, "INSERT INTO estacionamientos (nombre, lat, lng) VALUES ('Nuevo', -33.4264, -70.6172)");
  const cerca = await servidor(base, 'SELECT nombre FROM buscar_estacionamientos_radio(-33.4263, -70.6171, 5)');
  assert.deepEqual(cerca.slice(0, 3).map((l) => l.nombre), ['Casa de Ana', 'Nuevo', 'Patio por día']);
});
