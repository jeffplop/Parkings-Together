// Calles del mapa. Por defecto, Esri World Dark Gray: oscuro y sin clave. CARTO, que se
// usaba antes, exige una desde 2025 y sin ella escribe "API KEY REQUIRED" sobre el mapa.
// Se puede cambiar de proveedor con las variables NEXT_PUBLIC_MAP_TILES_*.

export const MAP_TILES_URL =
  process.env.NEXT_PUBLIC_MAP_TILES_URL ||
  'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';

export const MAP_TILES_ATTRIBUTION =
  process.env.NEXT_PUBLIC_MAP_TILES_ATTRIBUTION ||
  'Tiles &copy; Esri — Esri, DeLorme, NAVTEQ';

// `subdomains` solo se usa si la dirección trae {s}, como la de CARTO.
export const MAP_TILES_OPTIONS = {
  maxZoom: 20,
  attribution: MAP_TILES_ATTRIBUTION,
  subdomains: 'abcd',
};
