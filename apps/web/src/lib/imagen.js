// Fotos que suben las personas.

import { supabase } from '@parkings/supabase-db';

const carpetaPublica = (deposito) => supabase.storage.from(deposito).getPublicUrl('').data.publicUrl;

const ILEGIBLE = 'No pudimos leer esa foto. Prueba con un archivo JPG, PNG o WebP.';

/**
 * Copia más liviana de una foto. Al volver a dibujarla se pierden sus metadatos, entre
 * ellos la ubicación donde se tomó, que muchas veces es la casa de la persona.
 * @param {Blob} archivo
 * @param {number} lado  Máximo de píxeles del lado más largo.
 * @returns {Promise<Blob>} JPEG.
 */
async function reducirFoto(archivo, lado) {
  const original = await createImageBitmap(archivo).catch(() => { throw new Error(ILEGIBLE); });
  const escala = Math.min(1, lado / Math.max(original.width, original.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(original.width * escala);
  lienzo.height = Math.round(original.height * escala);
  const dibujo = lienzo.getContext('2d');
  dibujo.fillStyle = '#fff'; // el JPEG no tiene transparencia
  dibujo.fillRect(0, 0, lienzo.width, lienzo.height);
  dibujo.drawImage(original, 0, 0, lienzo.width, lienzo.height);
  original.close();
  const reducida = await new Promise((listo) => { lienzo.toBlob(listo, 'image/jpeg', 0.82); });
  if (!reducida) throw new Error(ILEGIBLE);
  return reducida;
}

/**
 * Reduce una foto y la guarda en la carpeta de la persona. Lanza un error con un mensaje
 * que se le puede mostrar.
 * @param {'avatars'|'parking-photos'|'review-photos'} deposito
 * @param {string} usuarioId
 * @param {Blob} archivo
 * @param {number} [lado]
 * @returns {Promise<string>} Dirección pública de la foto.
 */
export async function subirFoto(deposito, usuarioId, archivo, lado = 1600) {
  const foto = await reducirFoto(archivo, lado);
  const ruta = `${usuarioId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(deposito).upload(ruta, foto, { contentType: 'image/jpeg', cacheControl: '31536000' });
  if (error) throw new Error('No pudimos subir la foto. Revisa tu conexión e inténtalo de nuevo.');
  return supabase.storage.from(deposito).getPublicUrl(ruta).data.publicUrl;
}

/** Borra fotos que la persona quitó, para que no sigan públicas. Si falla, solo queda registrado. */
export async function borrarFotos(deposito, direcciones) {
  const carpeta = carpetaPublica(deposito);
  const rutas = direcciones.filter((d) => d.startsWith(carpeta)).map((d) => decodeURIComponent(d.slice(carpeta.length).split('?')[0]).replace(/^\//, ''));
  if (rutas.length === 0) return;
  const { error } = await supabase.storage.from(deposito).remove(rutas);
  if (error) console.error('[imagen] no se borró:', error.message);
}
