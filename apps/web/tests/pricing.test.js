import { calcTotal, calcBreakdown } from '../src/lib/pricing.js';

// ─── Fixtures ───────────────────────────────────────────────────────────────
const soloHora   = { precio_hora: 1000, price_per_minute: null,  price_per_day: null  };
const soloMin    = { precio_hora: null,  price_per_minute: 20,    price_per_day: null  };
const soloDia    = { precio_hora: null,  price_per_minute: null,  price_per_day: 10000 };
const completo   = { precio_hora: 1000, price_per_minute: 20,    price_per_day: 10000 };
const gratuito   = { precio_hora: null,  price_per_minute: null,  price_per_day: null  };
const horaDia    = { precio_hora: 1500, price_per_minute: null,  price_per_day: 12000 };


// ═══════════════════════════════════════════════════════════════════════════
// calcTotal
// ═══════════════════════════════════════════════════════════════════════════
describe('calcTotal — precio total por duración', () => {

  describe('casos base', () => {
    test('duración 0 → $0 con cualquier tarifa', () => {
      expect(calcTotal(0, 0, 0, soloHora)).toBe(0);
      expect(calcTotal(0, 0, 0, completo)).toBe(0);
    });

    test('estacionamiento gratuito (sin tarifas) → $0 siempre', () => {
      expect(calcTotal(0, 2, 30, gratuito)).toBe(0);
      expect(calcTotal(2, 0, 0,  gratuito)).toBe(0);
    });
  });

  describe('tarifa solo por hora', () => {
    test('1 hora exacta = $1.000', () => {
      expect(calcTotal(0, 1, 0, soloHora)).toBe(1000);
    });

    test('2 horas exactas = $2.000', () => {
      expect(calcTotal(0, 2, 0, soloHora)).toBe(2000);
    });

    test('media hora cuesta la mitad de la hora = $500', () => {
      expect(calcTotal(0, 0, 30, soloHora)).toBe(500);
    });

    test('1h 30min = $1.500, sin redondear a 2 horas', () => {
      expect(calcTotal(0, 1, 30, soloHora)).toBe(1500);
    });
  });

  describe('tarifa solo por minuto', () => {
    test('45 min × $20 = $900', () => {
      expect(calcTotal(0, 0, 45, soloMin)).toBe(900);
    });

    test('1 hora (60 min) × $20 = $1.200', () => {
      expect(calcTotal(0, 1, 0, soloMin)).toBe(1200);
    });

    test('con centavos redondea igual que la base de datos', () => {
      expect(calcTotal(0, 0, 50, { price_per_minute: 0.29 })).toBe(15);
    });
  });

  describe('tarifa solo por día', () => {
    test('1 día exacto = $10.000', () => {
      expect(calcTotal(1, 0, 0, soloDia)).toBe(10000);
    });

    test('2 días = $20.000', () => {
      expect(calcTotal(2, 0, 0, soloDia)).toBe(20000);
    });

    test('1 día + 3 horas = $10.000 + 3/24 de día ($1.250)', () => {
      expect(calcTotal(1, 3, 0, soloDia)).toBe(11250);
    });

    test('solo minutos con tarifa por día → la parte del día que corresponde', () => {
      expect(calcTotal(0, 0, 45, soloDia)).toBe(313); // 10.000 × 45 / 1.440 = 312,5
    });
  });

  describe('tarifas combinadas', () => {
    test('1 día + 2 horas + 30 min con tarifa completa', () => {
      // 1 día $10.000 + 2 horas $2.000 + 30 min × $20 ($600) = $12.600
      expect(calcTotal(1, 2, 30, completo)).toBe(12600);
    });

    test('1 día + 30 min sin tarifa por minuto → media hora en proporción', () => {
      // 1 día $12.000 + media hora $750 = $12.750
      expect(calcTotal(1, 0, 30, horaDia)).toBe(12750);
    });

    test('quedarse menos nunca cuesta más que el bloque completo', () => {
      expect(calcTotal(0, 23, 0, horaDia)).toBe(12000); // 23 × $1.500 = $34.500, pero el día vale $12.000
      expect(calcTotal(1, 10, 0, horaDia)).toBe(24000);
      expect(calcTotal(0, 0, 59, completo)).toBe(1000); // 59 × $20 = $1.180, pero la hora vale $1.000
    });

    test('alargar la estadía nunca la abarata', () => {
      for (const tarifas of [soloHora, soloMin, soloDia, completo, horaDia]) {
        const precios = Array.from({ length: 3000 }, (_, i) => calcTotal(0, 0, i, tarifas));
        expect(precios.every((p, i) => i === 0 || p >= precios[i - 1])).toBe(true);
      }
    });

    test('solo horas con tarifa hora+día', () => {
      // 3 horas < 1 día → se cobra como horas: 3 × $1.500 = $4.500
      expect(calcTotal(0, 3, 0, horaDia)).toBe(4500);
    });
  });
});


// ═══════════════════════════════════════════════════════════════════════════
// calcBreakdown
// ═══════════════════════════════════════════════════════════════════════════
describe('calcBreakdown — líneas de detalle de precio', () => {

  test('duración 0 → array vacío', () => {
    expect(calcBreakdown(0, 0, 0, completo)).toEqual([]);
  });

  test('1 día → 1 línea con label "1 día"', () => {
    const lines = calcBreakdown(1, 0, 0, completo);
    expect(lines).toHaveLength(1);
    expect(lines[0].label).toBe('1 día');
    expect(lines[0].sub).toBe(10000);
  });

  test('2 días → label plural "2 días"', () => {
    const lines = calcBreakdown(2, 0, 0, completo);
    expect(lines[0].label).toBe('2 días');
  });

  test('2 horas → label "2 horas"', () => {
    const lines = calcBreakdown(0, 2, 0, soloHora);
    expect(lines).toHaveLength(1);
    expect(lines[0].label).toBe('2 horas');
    expect(lines[0].sub).toBe(2000);
  });

  test('1 hora exacta → label singular "1 hora"', () => {
    const lines = calcBreakdown(0, 1, 0, soloHora);
    expect(lines[0].label).toBe('1 hora');
  });

  test('1 hora + 30 min → 2 líneas (hora + minutos)', () => {
    const lines = calcBreakdown(0, 1, 30, completo);
    expect(lines).toHaveLength(2);
    expect(lines[0].label).toBe('1 hora');
    expect(lines[1].label).toBe('30 min');
  });

  test('fracción de hora sin tarifa por minuto → línea en proporción', () => {
    expect(calcBreakdown(0, 0, 30, soloHora)).toEqual([{ label: '30 min', rate: 'en proporción', sub: 500 }]);
  });

  test('fracción con solo tarifa por día → línea en proporción', () => {
    expect(calcBreakdown(0, 0, 45, soloDia)).toEqual([{ label: '45 min', rate: 'en proporción', sub: 313 }]);
  });

  test('cuando las horas pasan del precio del día → una sola línea con el tope', () => {
    expect(calcBreakdown(1, 10, 30, horaDia)).toEqual([
      { label: '1 día', rate: 'a $12.000', sub: 12000 },
      { label: '10 h 30 min', rate: 'tope de 1 día', sub: 12000 },
    ]);
  });

  test('la suma de sub en todas las líneas coincide con calcTotal', () => {
    const p = completo;
    const lines = calcBreakdown(1, 2, 30, p);
    const sumaBreakdown = lines.reduce((acc, l) => acc + l.sub, 0);
    expect(sumaBreakdown).toBe(calcTotal(1, 2, 30, p));
  });
});
