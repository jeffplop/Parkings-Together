'use client';
import { useState } from 'react';

/**
 * Foto subida por una persona. Si no carga, muestra `respaldo` en vez de un ícono roto.
 *
 * Usa <img> y no next/image: las fotos ya se reducen al subirlas (lib/imagen.js), y pasarlas
 * por el optimizador gastaría la cuota de transformaciones de Vercel.
 */
export default function Foto({ src, alt, respaldo = null, ...resto }) {
  const [fallo, setFallo] = useState(null);
  if (!src || fallo === src) return respaldo;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFallo(src)} {...resto} />;
}
