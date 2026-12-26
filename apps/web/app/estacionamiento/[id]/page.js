import { cache } from 'react';
import { notFound } from 'next/navigation';
import PaginaLugar from '../../../src/components/lugar/PaginaLugar';
import { tarifa } from '../../../src/lib/formato';
import { buscarCerca, leerLugar, prepararLugares } from '../../../src/lib/lugaresPublicos';
import { leerResenas } from '../../../src/lib/resenas';
import { SITIO } from '../../../src/lib/sitio';

/** El estacionamiento publicado, o la página 404. Una sola lectura para metadatos y página. */
const leer = cache(async (id) => {
  const lugar = await leerLugar(id);
  return lugar && lugar.activo !== false ? lugar : notFound();
});

export async function generateMetadata({ params }) {
  const lugar = await leer((await params).id);
  const donde = lugar.comuna ? ` en ${lugar.comuna}` : '';
  const title = `${lugar.nombre}: estacionamiento${donde}`;
  const description = `Reserva en línea desde ${tarifa(lugar)}${donde}.${lugar.es_pmr ? ' Tiene plaza accesible.' : ''} ${lugar.descripcion ?? ''}`.trim().slice(0, 160);
  const url = `/estacionamiento/${lugar.id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'website', ...(lugar.photos?.length && { images: lugar.photos.slice(0, 1) }) },
  };
}

/** Ficha para buscadores. Sin dirección ni coordenadas, porque son casas de particulares. */
function datosEstructurados(lugar, resumen) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ParkingFacility',
    name: lugar.nombre,
    url: `${SITIO}/estacionamiento/${lugar.id}`,
    description: lugar.descripcion ?? undefined,
    image: lugar.photos?.length ? lugar.photos : undefined,
    address: { '@type': 'PostalAddress', addressLocality: lugar.comuna ?? undefined, addressCountry: 'CL' },
    priceRange: tarifa(lugar),
    amenityFeature: lugar.es_pmr ? [{ '@type': 'LocationFeatureSpecification', name: 'Plaza para movilidad reducida', value: true }] : undefined,
    aggregateRating: resumen?.total
      ? { '@type': 'AggregateRating', ratingValue: Number(resumen.promedio.toFixed(1)), reviewCount: resumen.total }
      : undefined,
  };
}

async function leerCercanos({ id, lat, lng }) {
  const { filas } = await buscarCerca(Number(lat), Number(lng), 3);
  return prepararLugares(filas.filter((p) => p.id !== id).slice(0, 3));
}

export default async function PaginaEstacionamiento({ params }) {
  const lugar = await leer((await params).id);
  // Lo secundario no puede dejar a nadie sin ver el estacionamiento.
  const [resenas, cercanos] = await Promise.all([leerResenas(lugar.id).catch(() => null), leerCercanos(lugar).catch(() => [])]);
  // Los textos los escriben personas: se escapa `<` para que no puedan cerrar el script.
  const jsonLd = JSON.stringify(datosEstructurados(lugar, resenas?.resumen)).replace(/</g, '\\u003c');
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <PaginaLugar lugar={lugar} resenas={resenas} cercanos={cercanos} />
    </>
  );
}
