// Datos inventados para las pruebas en navegador: Ana arrienda dos lugares y también reserva.
// TABLAS y RPC reemplazan a Supabase; API, a las rutas de /api cuando hay una sesión.

const en = (minutos) => new Date(Date.now() + minutos * 60_000).toISOString();
const DIA = 1440;
const uuid = (n) => `0000000${n}-aaaa-4bbb-8ccc-00000000000${n}`;

export const USUARIO = {
  id: 'a0000000-0000-4000-8000-000000000001', email: 'ana@example.com', aud: 'authenticated', role: 'authenticated', created_at: en(-90 * DIA),
  user_metadata: { nombre: 'Ana', rol: 'arrendador' }, app_metadata: {},
};

const LUGARES = [
  {
    id: 1, nombre: 'Casa con patio techado', comuna: 'Providencia', direccion: 'Los Aromos 1234', lat: -33.4263, lng: -70.6171,
    descripcion: 'Portón automático y espacio para camionetas.', arrendador: 'Ana Pérez', user_id: USUARIO.id, activo: true, photos: null,
    precio_hora: 1500, price_per_day: 9000, price_per_minute: null, es_pmr: true, allowed_vehicle_types: ['car', 'motorcycle'],
    total_spots: 6, occupied_spots: 1, rating: 4.5, reviews_count: 2, created_at: en(-80 * DIA),
  },
  {
    id: 2, nombre: 'Subterráneo Apoquindo', comuna: 'Las Condes', direccion: 'Av. Apoquindo 4501', lat: -33.4145, lng: -70.5833,
    descripcion: null, arrendador: 'Ana Pérez', user_id: USUARIO.id, activo: true, photos: ['https://images.unsplash.com/entrada.jpg', 'https://images.unsplash.com/plaza.jpg'],
    precio_hora: 2200, price_per_day: null, price_per_minute: null, es_pmr: false, allowed_vehicle_types: ['car'],
    total_spots: 2, occupied_spots: 2, rating: 0, reviews_count: 0, created_at: en(-40 * DIA),
  },
];

const RESENAS = [
  { id: 'r1', calificacion: 5, comentario: 'Muy cómodo y seguro.', review_photo_url: null, created_at: en(-14 * DIA), autor: 'Paula S.', avatar_url: null },
  { id: 'r2', calificacion: 4, comentario: 'Fácil de encontrar, el portón es angosto.', review_photo_url: null, created_at: en(-40 * DIA), autor: 'Iván T.', avatar_url: null },
];

export const TABLAS = {
  estacionamientos: LUGARES,
  perfiles: [{ id: USUARIO.id, nombre: 'Ana Pérez', telefono: '+56912345678', rol: 'arrendador', plan: 'free', requiere_pmr: false, tipo_vehiculo: 'auto', empresa: null, avatar_url: null }],
  vehiculos: [
    { id: 'v1', user_id: USUARIO.id, patente: 'ABCD12', marca: 'Kia', modelo: 'Rio', color: 'Rojo', es_principal: true },
    { id: 'v2', user_id: USUARIO.id, patente: 'FGHJ34', marca: 'Suzuki', modelo: 'Swift', color: 'Azul', es_principal: false },
  ],
};

export const RPC = {
  buscar_estacionamientos_radio: LUGARES,
  obtener_resenas: RESENAS.map(({ autor, ...r }) => ({ ...r, autor_nombre: autor, autor_apellido: null, autor_avatar_url: null })),
};

const lugar = (id, extra) => ({ ...LUGARES[id - 1], anfitrion: 'Marcela R.', direccion: null, ...extra });
const reserva = (n, estado, inicio, horas, extra) => ({
  id: uuid(n), estado, fecha_inicio: en(inicio), fecha_fin: en(inicio + horas * 60), duration_hours: horas, precio_total: horas * 1500, spot_label: 'A2',
  patente_registrada: 'ABCD12', calificacion: null, comentario: null, review_photo_url: null, created_at: en(inicio - 200), estacionamiento_id: 1, estacionamiento: lugar(1), ...extra,
});

export const HECHAS = [
  reserva(1, 'confirmada', 95, 2, { pago: 'pagada', medio: 'webpay', estacionamiento: lugar(1, { direccion: 'Los Aromos 1234' }) }),
  reserva(2, 'pendiente', 1500, 2, { pago: null, medio: null }),
  reserva(3, 'pendiente', 2900, 5, { pago: 'efectivo', medio: 'efectivo', patente_registrada: null }),
  reserva(4, 'completada', -3000, 2, { pago: 'pagada', medio: 'webpay' }),
  reserva(5, 'completada', -9000, 2, { pago: 'pagada', medio: 'efectivo', calificacion: 4, comentario: 'Fácil de encontrar.' }),
  reserva(6, 'cancelada', -12000, 2, { pago: 'devuelta', medio: 'webpay' }),
];

const propio = { ...LUGARES[0], arrendador: 'Ana' };
const RECIBIDAS = [
  reserva(7, 'pendiente', 120, 2, { pago: 'efectivo', medio: 'efectivo', estacionamiento: propio, conductor: 'Diego M.' }),
  reserva(8, 'confirmada', -10, 2, { pago: 'pagada', medio: 'webpay', estacionamiento: propio, conductor: 'Paula S.', spot_label: 'A1' }),
  reserva(9, 'activa', -100, 2, { pago: 'efectivo', medio: 'efectivo', estacionamiento: propio, conductor: 'Iván T.', spot_label: 'A3' }),
  reserva(10, 'activa', -5, 1, { pago: 'pagada', medio: 'webpay', estacionamiento: propio, conductor: 'Sara V.', spot_label: 'A4' }),
];

const bien = (data, extra) => ({ success: true, data, ...extra });
const ESTADOS = ['reservada', 'libre', 'no_disponible', 'libre', 'libre', 'retenida'];

/** Respuestas por `MÉTODO ruta`. Reciben los parámetros de la dirección y el cuerpo. */
export const API = {
  'GET /api/avisos': () => bien({ nombre: 'Ana Pérez', mensajes: 3, reservas: 1 }),
  'GET /api/mapas/search': (q) => bien(q.get('id') ? LUGARES[0] : LUGARES),
  'GET /api/mapas/geocodificar': () => bien([{ nombre: 'Los Leones 200', detalle: 'Providencia, Chile', lat: -33.4215, lng: -70.6085, comuna: 'Providencia' }]),
  'GET /api/precios/sugerencia': () => ({ success: true, sugerido: 1700, min: 1200, max: 2300, comparables: 6 }),
  'POST /api/mapas/search': (q, cuerpo) => bien({ ...LUGARES[0], ...cuerpo, id: 3 }),
  'GET /api/resenas': () => bien(RESENAS, { resumen: { total: 2, promedio: 4.5, distribucion: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } } }),
  'GET /api/favoritos': () => bien([{ id: 'f1', estacionamiento_id: 1, estacionamiento: LUGARES[0] }]),
  'GET /api/premium': () => bien({ plan: 'free', rol: 'arrendador' }),
  'GET /api/reservas/plazas': () => ({ success: true, libres: 3, total: 6, plazas: ESTADOS.map((estado, i) => ({ etiqueta: `A${i + 1}`, pmr: i > 3, estado })) }),
  'POST /api/mapas/locks': () => ({ success: true, lockId: 'l1' }),
  'DELETE /api/mapas/locks': () => ({ success: true }),
  'POST /api/reservas/reserve': (q, { fecha_inicio, fecha_fin, spot_label }) => ({ success: true, reserva: { ...HECHAS[1], fecha_inicio, fecha_fin, spot_label, precio_total: 1500 } }),
  'POST /api/pagos': () => ({ success: true, payment: { id: 'p1', status: 'pending' } }),
  'GET /api/pagos': (q) => bien({ estado: q.get('id'), monto: 3000, proveedor: 'webpay', reserva_id: uuid(1) }),
  'GET /api/reservas/manage': (q) => (q.get('scope') === 'arrendador' ? bien(RECIBIDAS, { estacionamientos: 2 }) : bien(HECHAS)),
  'PATCH /api/reservas/manage': (q, { action }) => ({ success: true, reserva: HECHAS[0], ...(action === 'cancelar' && { devolucion: 'devuelta' }) }),
  'GET /api/reservas/verificar': () => bien({ codigo: '00000008', estado: 'confirmada', inicio: en(-10), fin: en(110), plaza: 'A1', estacionamiento: LUGARES[0].nombre, comuna: 'Providencia', precio_total: 3000, pago: 'pagada', medio: 'webpay', anfitrion: true, patente: 'ABCD12' }),
  'GET /api/chat/conversaciones': () => bien([
    { id: 'c1', estacionamiento_id: 1, estacionamiento_nombre: LUGARES[0].nombre, otro_nombre: 'Diego M.', soy: 'arrendador', last_message: '¿El portón se abre desde afuera?', last_message_at: en(-12), unread: 3, visto: true },
    { id: 'c2', estacionamiento_id: 2, estacionamiento_nombre: 'Patio Barrio Italia', otro_nombre: 'Marcela R.', soy: 'conductor', last_message: 'Perfecto, nos vemos el viernes.', last_message_at: en(-1700), unread: 0, visto: true },
  ], { totalUnread: 3 }),
  'GET /api/chat/mensajes': () => bien([
    { id: 'm1', sender_id: 'diego', body: 'Hola, reservé para hoy en la tarde.', created_at: en(-40) },
    { id: 'm2', sender_id: USUARIO.id, body: 'Hola Diego. La plaza es la A2, al fondo a la derecha.', created_at: en(-30) },
    { id: 'm3', sender_id: 'diego', body: '¿El portón se abre desde afuera?', created_at: en(-12) },
  ], { me: USUARIO.id }),
};
