import { supabase } from '@parkings/supabase-db';
import { SITIO } from '../src/lib/sitio';

export const revalidate = 3600;

const PAGINAS = ['', '/mapa', '/ranking', '/premium', '/terminos', '/privacidad'];

/** Direcciones públicas: las páginas fijas y la ficha de cada estacionamiento publicado. */
export default async function sitemap() {
  const { data, error } = await supabase.from('estacionamientos').select('id').eq('activo', true).order('id');
  if (error) console.error('[sitemap] sin fichas:', error.message); // las páginas fijas salen igual
  const fichas = (data ?? []).map(({ id }) => `/estacionamiento/${id}`);
  return [...PAGINAS, ...fichas].map((ruta) => ({ url: SITIO + ruta }));
}
