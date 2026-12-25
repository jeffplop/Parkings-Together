// Vuelta de los enlaces que Supabase envía por correo.
//
// La sesión viene en la parte de la dirección que sigue al #, que no llega al servidor: el
// navegador la conserva al redirigir y la página /auth la recoge. Aquí solo se decide a
// dónde ir después, y si el enlace ya no sirve.

import { NextResponse } from 'next/server';
import { destinoSeguro } from '../../../src/lib/acceso';

export function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const destino = destinoSeguro(searchParams.get('next'));
  const params = new URLSearchParams({
    ...(searchParams.has('error') && { aviso: 'enlace' }),
    ...(destino && { redirectTo: destino }),
  });
  return NextResponse.redirect(`${origin}/auth?${params}`);
}
