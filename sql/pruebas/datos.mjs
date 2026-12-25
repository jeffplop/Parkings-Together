// Personas, lugares y reservas de ejemplo para las pruebas.

export const ANA = 'a0000000-0000-4000-8000-000000000001'; // anfitriona
export const LUIS = 'a0000000-0000-4000-8000-000000000002'; // conductor
export const EVA = 'a0000000-0000-4000-8000-000000000003'; // no participa en nada
export const PENDIENTE = 'b0000000-0000-4000-8000-000000000001';
export const PAGADA = 'b0000000-0000-4000-8000-000000000002';
export const TERMINADA = 'b0000000-0000-4000-8000-000000000003';
export const EN_CURSO = 'b0000000-0000-4000-8000-000000000004'; // confirmada, y ya empezó
export const [CASA, DEMO, PATIO, CERRADO] = [1, 2, 3, 4];

export const DATOS = `
  INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
    ('${ANA}', 'ana@prueba.cl', '{"nombre": "Ana Rojas Soto", "rol": "arrendador"}'),
    ('${LUIS}', 'luis@prueba.cl', '{"nombre": "Luis Pérez Vera"}'),
    ('${EVA}', 'eva@prueba.cl', '{"nombre": "Eva"}');
  INSERT INTO estacionamientos (nombre, lat, lng, direccion, arrendador, user_id, total_spots, activo, precio_hora, price_per_day) VALUES
    ('Casa de Ana', -33.4263, -70.6171, 'Los Leones 123', 'Ana R.', '${ANA}', 2, true, 1500, NULL),
    ('Recinto 50% techado', -33.0472, -71.6127, 'Muelle 1', NULL, NULL, 9, true, 1000, NULL),
    ('Patio por día', -33.4270, -70.6180, 'Los Leones 200', 'Ana R.', '${ANA}', 1, true, NULL, 8000),
    ('Cerrado', -33.4280, -70.6190, 'Los Leones 300', 'Ana R.', '${ANA}', 1, false, 1500, NULL);
  INSERT INTO reservas (id, estacionamiento_id, conductor_id, estado, spot_label, precio_total, fecha_inicio, fecha_fin, calificacion, comentario) VALUES
    ('${PENDIENTE}', ${CASA}, '${LUIS}', 'pendiente', 'A1', 3000, now() + '5 days', now() + '5 days 2 hours', NULL, NULL),
    ('${PAGADA}', ${CASA}, '${LUIS}', 'confirmada', 'A1', 3000, now() + '6 days', now() + '6 days 2 hours', NULL, NULL),
    ('${TERMINADA}', ${CASA}, '${LUIS}', 'completada', 'A1', 3000, now() - interval '3 days', now() - interval '2 days', 4, 'Buen acceso'),
    ('${EN_CURSO}', ${CASA}, '${LUIS}', 'confirmada', 'A2', 3000, now() - interval '1 hour', now() + interval '1 hour', NULL, NULL);
  INSERT INTO payments (reserva_id, user_id, amount, status, provider) VALUES ('${PAGADA}', '${LUIS}', 3000, 'completed', 'webpay');
  INSERT INTO spot_locks (estacionamiento_id, spot_label, user_id) VALUES (${DEMO}, 'A1', '${LUIS}');
  INSERT INTO storage.objects (bucket_id, name) VALUES ('parking-photos', '${ANA}/entrada.jpg');
`;
