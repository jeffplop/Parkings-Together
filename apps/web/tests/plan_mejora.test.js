// ════════════════════════════════════════════════════════════════════════════
// Plan de mejora TCY0101 — pruebas que verifican las 4 correcciones del sistema.
//
// Cada bloque corresponde a un caso de prueba (CP) que resultó FALLIDO en los
// ciclos de ejecución y que, tras corregir el sistema, debe resultar VÁLIDO
// (rúbrica ET, puntos 3.3 y 3.4).
//
//   CP-14 / DEF-02  Pago en efectivo no propagaba el monto (+ smell SonarQube S930)
//   CP-07 / DEF-01  La búsqueda devolvía HTTP 500 ante una caída de la BD
//   CP-12 / DEF-03  Reprogramar aceptaba una ventana temporal inválida
//   CP-13 / DEF-04  Se podía calificar una reserva no completada
// ════════════════════════════════════════════════════════════════════════════

// ── Mock de la capa de datos (Supabase) ──────────────────────────────────────
jest.mock('@parkings/supabase-db', () => {
  const state = {
    throwOnSelect: false,                        // simula caída de BD en lecturas
    singleResult: { data: null, error: null },   // resultado de .single()
    rpcResult: { data: { id: 1 }, error: null }, // resultado de .rpc()
    queryResult: { data: [], error: null },      // resultado de un builder "awaited"
    user: { id: 'u1' },
  };
  function makeBuilder() {
    const b = {};
    ['select', 'eq', 'in', 'order', 'update', 'insert', 'delete', 'ilike', 'gte', 'lte'].forEach(
      (m) => { b[m] = () => b; }
    );
    b.single = () => Promise.resolve(state.singleResult);
    b.then = (resolve, reject) => {
      const p = state.throwOnSelect
        ? Promise.reject(new TypeError('fetch failed'))
        : Promise.resolve(state.queryResult);
      return p.then(resolve, reject);
    };
    return b;
  }
  const db = {
    from: () => makeBuilder(),
    rpc: () => Promise.resolve(state.rpcResult),
    auth: { getUser: () => Promise.resolve({ data: { user: state.user } }) },
  };
  return { __state: state, supabase: db, getSupabaseWithToken: () => db };
});

import { __state } from '@parkings/supabase-db';
import { createCharge } from '../src/lib/payments.js';
import { GET as searchGET } from '../app/api/mapas/search/route.js';
import { PATCH as managePATCH } from '../app/api/reservas/manage/route.js';

function patchReq(body) {
  return new Request('http://localhost/api/reservas/manage', {
    method: 'PATCH',
    headers: { authorization: 'Bearer token-de-prueba', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  __state.throwOnSelect = false;
  __state.singleResult = { data: null, error: null };
  __state.rpcResult = { data: { id: 1 }, error: null };
  __state.queryResult = { data: [], error: null };
});

// ── CP-14 / DEF-02 ───────────────────────────────────────────────────────────
describe('CP-14 / DEF-02 — el pago en efectivo registra el monto', () => {
  test('createCharge("efectivo") propaga el monto en raw.amount', async () => {
    const r = await createCharge('efectivo', { amount: 5000 });
    expect(r.status).toBe('pending');
    expect(r.raw.amount).toBe(5000); // antes: undefined
  });
});

// ── CP-07 / DEF-01 ───────────────────────────────────────────────────────────
describe('CP-07 / DEF-01 — la búsqueda degrada con gracia ante una caída de BD', () => {
  test('GET /api/mapas/search responde 200 con lista vacía si la BD no responde', async () => {
    __state.throwOnSelect = true; // la BD lanza "fetch failed"
    const res = await searchGET(new Request('http://localhost/api/mapas/search?q=plaza'));
    expect(res.status).toBe(200); // antes: 500
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(Array.isArray(json.data)).toBe(true);
    expect(json.data).toHaveLength(0);
  });

  test('con la BD disponible, la búsqueda responde 200 normalmente', async () => {
    __state.queryResult = { data: [{ id: 1, nombre: 'Parking Plaza' }], error: null };
    const res = await searchGET(new Request('http://localhost/api/mapas/search?q=plaza'));
    expect(res.status).toBe(200);
  });
});

// ── CP-12 / DEF-03 ───────────────────────────────────────────────────────────
describe('CP-12 / DEF-03 — reprogramar valida la ventana temporal', () => {
  test('rechaza (400) cuando la fecha de término es anterior a la de inicio', async () => {
    const res = await managePATCH(patchReq({
      action: 'reprogramar', reserva_id: 1,
      fecha_inicio: '2030-01-02T10:00:00Z',
      fecha_fin: '2030-01-01T10:00:00Z', // término < inicio
    }));
    expect(res.status).toBe(400); // antes: 200
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  test('acepta una ventana válida (no la rechaza la validación)', async () => {
    const res = await managePATCH(patchReq({
      action: 'reprogramar', reserva_id: 1,
      fecha_inicio: '2030-01-01T10:00:00Z',
      fecha_fin: '2030-01-01T12:00:00Z',
    }));
    expect(res.status).toBe(200);
  });
});

// ── CP-13 / DEF-04 ───────────────────────────────────────────────────────────
describe('CP-13 / DEF-04 — solo se califica una reserva completada', () => {
  test('rechaza (409) calificar una reserva en estado "activa"', async () => {
    __state.singleResult = { data: { estado: 'activa', calificacion: null }, error: null };
    const res = await managePATCH(patchReq({ action: 'calificar', reserva_id: 1, calificacion: 5 }));
    expect(res.status).toBe(409); // antes: 200
    const json = await res.json();
    expect(json.success).toBe(false);
  });

  test('permite calificar una reserva "completada" aún sin calificación', async () => {
    __state.singleResult = { data: { estado: 'completada', calificacion: null }, error: null };
    const res = await managePATCH(patchReq({ action: 'calificar', reserva_id: 1, calificacion: 5 }));
    expect(res.status).toBe(200);
  });
});
