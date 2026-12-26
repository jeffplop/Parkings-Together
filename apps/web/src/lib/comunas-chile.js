// Las 16 regiones de Chile y sus 346 comunas.
//
// Los límites de cada región son un rectángulo aproximado: sirven para adivinar dónde
// está la persona, no para decidir a qué región pertenece un estacionamiento. Para eso
// manda su comuna (ver `regionDe`).

const lista = (texto) => texto.split(', ');

export const REGIONES = [
  {
    id: 'rm',
    nombre: 'Región Metropolitana',
    latMin: -33.9, latMax: -33, lngMin: -71.2, lngMax: -70.2,
    comunas: lista('Alhué, Buin, Calera de Tango, Cerrillos, Cerro Navia, Colina, Conchalí, Curacaví, El Bosque, El Monte, Estación Central, Huechuraba, Independencia, Isla de Maipo, La Cisterna, La Florida, La Granja, La Pintana, La Reina, Lampa, Las Condes, Lo Barnechea, Lo Espejo, Lo Prado, Macul, Maipú, María Pinto, Melipilla, Ñuñoa, Padre Hurtado, Paine, Pedro Aguirre Cerda, Peñaflor, Peñalolén, Pirque, Providencia, Pudahuel, Puente Alto, Quilicura, Quinta Normal, Recoleta, Renca, San Bernardo, San Joaquín, San José de Maipo, San Miguel, San Pedro, San Ramón, Santiago, Talagante, Tiltil, Vitacura'),
  },
  {
    id: 'valpo',
    nombre: 'Valparaíso',
    latMin: -33.8, latMax: -32, lngMin: -71.8, lngMax: -70.4,
    comunas: lista('Algarrobo, Cabildo, Calle Larga, Cartagena, Casablanca, Catemu, Concón, El Quisco, El Tabo, Hijuelas, Isla de Pascua, Juan Fernández, La Calera, La Cruz, La Ligua, Limache, Llaillay, Los Andes, Nogales, Olmué, Panquehue, Papudo, Petorca, Puchuncaví, Putaendo, Quillota, Quilpué, Quintero, Rinconada, San Antonio, San Esteban, San Felipe, Santa María, Santo Domingo, Valparaíso, Villa Alemana, Viña del Mar, Zapallar'),
  },
  {
    id: 'ohiggins',
    nombre: "O'Higgins",
    latMin: -35, latMax: -33.8, lngMin: -71.8, lngMax: -70,
    comunas: lista('Chépica, Chimbarongo, Codegua, Coinco, Coltauco, Doñihue, Graneros, La Estrella, Las Cabras, Litueche, Lolol, Machalí, Malloa, Marchihue, Mostazal, Nancagua, Navidad, Olivar, Palmilla, Paredones, Peralillo, Peumo, Pichidegua, Pichilemu, Placilla, Pumanque, Quinta de Tilcoco, Rancagua, Rengo, Requínoa, San Fernando, San Vicente, Santa Cruz'),
  },
  {
    id: 'maule',
    nombre: 'Maule',
    latMin: -36.5, latMax: -35, lngMin: -72.5, lngMax: -70.5,
    comunas: lista('Cauquenes, Chanco, Colbún, Constitución, Curepto, Curicó, Empedrado, Hualañé, Licantén, Linares, Longaví, Maule, Molina, Parral, Pelarco, Pelluhue, Pencahue, Rauco, Retiro, Río Claro, Romeral, Sagrada Familia, San Clemente, San Javier, San Rafael, Talca, Teno, Vichuquén, Villa Alegre, Yerbas Buenas'),
  },
  {
    id: 'nuble',
    nombre: 'Ñuble',
    latMin: -37.3, latMax: -36.5, lngMin: -73, lngMax: -71,
    comunas: lista('Bulnes, Chillán, Chillán Viejo, Cobquecura, Coelemu, Coihueco, El Carmen, Ninhue, Ñiquén, Pemuco, Pinto, Portezuelo, Quillón, Quirihue, Ránquil, San Carlos, San Fabián, San Ignacio, San Nicolás, Treguaco, Yungay'),
  },
  {
    id: 'biobio',
    nombre: 'Biobío',
    latMin: -38.5, latMax: -37.3, lngMin: -74, lngMax: -71,
    comunas: lista('Alto Biobío, Antuco, Arauco, Cabrero, Cañete, Chiguayante, Concepción, Contulmo, Coronel, Curanilahue, Florida, Hualpén, Hualqui, Laja, Lebu, Los Álamos, Los Ángeles, Lota, Mulchén, Nacimiento, Negrete, Penco, Quilaco, Quilleco, San Pedro de la Paz, San Rosendo, Santa Bárbara, Santa Juana, Talcahuano, Tirúa, Tomé, Tucapel, Yumbel'),
  },
  {
    id: 'araucania',
    nombre: 'La Araucanía',
    latMin: -39.8, latMax: -38.5, lngMin: -73.5, lngMax: -71,
    comunas: lista('Angol, Carahue, Cholchol, Collipulli, Cunco, Curacautín, Curarrehue, Ercilla, Freire, Galvarino, Gorbea, Lautaro, Loncoche, Lonquimay, Los Sauces, Lumaco, Melipeuco, Nueva Imperial, Padre Las Casas, Perquenco, Pitrufquén, Pucón, Purén, Renaico, Saavedra, Temuco, Teodoro Schmidt, Toltén, Traiguén, Victoria, Vilcún, Villarrica'),
  },
  {
    id: 'losrios',
    nombre: 'Los Ríos',
    latMin: -40.5, latMax: -39.8, lngMin: -73.5, lngMax: -71.5,
    comunas: lista('Corral, Futrono, La Unión, Lago Ranco, Lanco, Los Lagos, Máfil, Mariquina, Paillaco, Panguipulli, Río Bueno, Valdivia'),
  },
  {
    id: 'loslagos',
    nombre: 'Los Lagos',
    latMin: -43.5, latMax: -40.5, lngMin: -73.8, lngMax: -71.5,
    comunas: lista('Ancud, Calbuco, Castro, Chaitén, Chonchi, Cochamó, Curaco de Vélez, Dalcahue, Fresia, Frutillar, Futaleufú, Hualaihué, Llanquihue, Los Muermos, Maullín, Osorno, Palena, Puerto Montt, Puerto Octay, Puerto Varas, Puqueldón, Purranque, Puyehue, Queilén, Quellón, Quemchi, Quinchao, Río Negro, San Juan de la Costa, San Pablo'),
  },
  {
    id: 'atacama',
    nombre: 'Atacama',
    latMin: -29, latMax: -25, lngMin: -71, lngMax: -68,
    comunas: lista('Alto del Carmen, Caldera, Chañaral, Copiapó, Diego de Almagro, Freirina, Huasco, Tierra Amarilla, Vallenar'),
  },
  {
    id: 'coquimbo',
    nombre: 'Coquimbo',
    latMin: -32.3, latMax: -29, lngMin: -71.5, lngMax: -69.5,
    comunas: lista('Andacollo, Canela, Combarbalá, Coquimbo, Illapel, La Higuera, La Serena, Los Vilos, Monte Patria, Ovalle, Paihuano, Punitaqui, Río Hurtado, Salamanca, Vicuña'),
  },
  {
    id: 'tarapaca',
    nombre: 'Tarapacá',
    latMin: -21.5, latMax: -18.5, lngMin: -70.5, lngMax: -68.5,
    comunas: lista('Alto Hospicio, Camiña, Colchane, Huara, Iquique, Pica, Pozo Almonte'),
  },
  {
    id: 'antofagasta',
    nombre: 'Antofagasta',
    latMin: -25, latMax: -21.5, lngMin: -70.5, lngMax: -67,
    comunas: lista('Antofagasta, Calama, María Elena, Mejillones, Ollagüe, San Pedro de Atacama, Sierra Gorda, Taltal, Tocopilla'),
  },
  {
    id: 'arica',
    nombre: 'Arica y Parinacota',
    latMin: -19.5, latMax: -17.5, lngMin: -70.5, lngMax: -69,
    comunas: lista('Arica, Camarones, General Lagos, Putre'),
  },
  {
    id: 'aysen',
    nombre: 'Aysén',
    latMin: -49, latMax: -43.5, lngMin: -75.5, lngMax: -71,
    comunas: lista("Aysén, Chile Chico, Cisnes, Cochrane, Coyhaique, Guaitecas, Lago Verde, O'Higgins, Río Ibáñez, Tortel"),
  },
  {
    id: 'magallanes',
    nombre: 'Magallanes',
    latMin: -56, latMax: -49, lngMin: -75.5, lngMax: -66,
    comunas: lista('Antártica, Cabo de Hornos, Laguna Blanca, Natales, Porvenir, Primavera, Punta Arenas, Río Verde, San Gregorio, Timaukel, Torres del Paine'),
  },
];

/** Región que contiene esas coordenadas, o null. */
export function detectarRegion(lat, lng) {
  return REGIONES.find((r) => lat >= r.latMin && lat <= r.latMax && lng >= r.lngMin && lng <= r.lngMax) || null;
}

const normalizar = (texto) => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const REGION_DE_COMUNA = new Map(REGIONES.flatMap((r) => r.comunas.map((c) => [normalizar(c), r])));

/** Región de un estacionamiento: por su comuna y, si no la tiene, por sus coordenadas. */
export function regionDe({ comuna, lat, lng } = {}) {
  return REGION_DE_COMUNA.get(normalizar(comuna)) ?? detectarRegion(Number(lat), Number(lng));
}

const COMUNA = new Map(REGIONES.flatMap((r) => r.comunas.map((c) => [normalizar(c), c])));

/** Nombre oficial de una comuna escrita de cualquier forma ("nunoa" → "Ñuñoa"), o null. */
export const nombreDeComuna = (texto) => COMUNA.get(normalizar(texto)) ?? null;
