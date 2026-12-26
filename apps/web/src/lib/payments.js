// Pagos que se registran sin salir del sitio (patrón Strategy). Los usa POST /api/pagos.
//
//   · 'efectivo'  se paga al llegar: queda 'pending' hasta que el anfitrión lo marca cobrado
//   · 'mock'      simulado e inmediato, para demostraciones
//   · 'webpay'    simulado. La ruta no lo acepta: un pago con tarjeta no se anota a mano
//
// Todos devuelven { status: 'completed' | 'pending' | 'failed', transactionId, raw }.
//
// El cobro con tarjeta de verdad va por otro camino, porque la persona sale al sitio de
// Transbank y vuelve: src/lib/webpay.js y app/api/pagos/webpay. Ver docs/PAGOS.md.

export const PAYMENT_PROVIDERS = Object.freeze(['mock', 'efectivo', 'webpay']);

export function isValidProvider(provider) {
  return PAYMENT_PROVIDERS.includes(provider);
}

export function genTransactionId(prefix = 'TXN') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export function isWebpayConfigured() {
  return Boolean(process.env.TRANSBANK_COMMERCE_CODE && process.env.TRANSBANK_API_KEY);
}

// ── Proveedores ─────────────────────────────────────────────────────────────

async function chargeMock({ amount }) {
  return { status: 'completed', transactionId: genTransactionId('TXN'), raw: { simulated: true, amount } };
}

async function chargeEfectivo({ amount } = {}) {
  // El dinero se entrega en persona: la reserva queda pagada al confirmarse en sitio.
  // Se registra el monto comprometido (igual que los demás proveedores) para dejar
  // trazabilidad del cobro pendiente. Recibe `params` explícitamente: así la firma
  // es coherente con createCharge() y se elimina el hallazgo SonarQube S930
  // ("function expects no arguments, but 1 was provided").
  return {
    status: 'pending',
    transactionId: genTransactionId('CASH'),
    raw: { method: 'efectivo', amount: amount ?? null },
  };
}

async function chargeWebpay({ amount } = {}) {
  // Recibe `params` explícitamente (firma coherente con createCharge): elimina el
  // hallazgo SonarQube S930 también en este proveedor y deja trazado el monto.
  if (!isWebpayConfigured()) {
    return {
      status: 'completed',
      transactionId: genTransactionId('WP-SIM'),
      raw: {
        simulated: true,
        provider: 'webpay',
        amount: amount ?? null,
        note: 'Registro simulado. El cobro real se hace en /api/pagos/webpay/init.',
      },
    };
  }

  return {
    status: 'completed',
    transactionId: genTransactionId('WP'),
    raw: {
      configured: true,
      amount: amount ?? null,
      note: 'Registro simulado. El cobro real se hace en /api/pagos/webpay/init.',
    },
  };
}

/**
 * Punto de entrada único. Crea un cobro con el proveedor indicado.
 * @param {'mock'|'efectivo'|'webpay'} provider
 * @param {{ amount:number, buyOrder?:string, sessionId?:string, returnUrl?:string, metadata?:object }} params
 * @returns {Promise<{status:string, transactionId:string, raw:object}>}
 */
export async function createCharge(provider, params = {}) {
  switch (provider) {
    case 'webpay':   return chargeWebpay(params);
    case 'efectivo': return chargeEfectivo(params);
    case 'mock':
    default:         return chargeMock(params);
  }
}
