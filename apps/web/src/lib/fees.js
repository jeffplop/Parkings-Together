// Reparto de cada pago entre la plataforma y el anfitrión.
//
// La persona paga el total a Parkings Together (un único comercio Transbank). De ese
// total la plataforma retiene su comisión y el resto se le debe al anfitrión:
//
//   platform_fee = ingreso de Parkings Together
//   owner_payout = amount - platform_fee
//
// La comisión depende del plan del anfitrión y es la que se publica en /premium: las dos
// salen de `COMISION_ANFITRION` (planes.js), para que no se cobre algo distinto.

import { COMISION_ANFITRION } from './planes';

/**
 * @param {number} amount  Monto total cobrado (CLP).
 * @param {string} [plan]  Plan del anfitrión. Uno desconocido paga la comisión del gratuito.
 * @returns {{ amount:number, platformFee:number, ownerPayout:number, feePct:number }}
 */
export function splitAmount(amount, plan) {
  const total = Math.max(0, Math.round(Number(amount) || 0));
  const feePct = COMISION_ANFITRION[plan] ?? COMISION_ANFITRION.free;
  const platformFee = Math.round((total * feePct) / 100);
  return { amount: total, platformFee, ownerPayout: total - platformFee, feePct };
}

/** Los mismos datos, con los nombres que se guardan en `payments.metadata`. */
export function feeMetadata(amount, plan) {
  const { platformFee, ownerPayout, feePct } = splitAmount(amount, plan);
  return { fee_pct: feePct, platform_fee: platformFee, owner_payout: ownerPayout };
}
