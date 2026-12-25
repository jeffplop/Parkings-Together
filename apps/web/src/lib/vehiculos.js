/** Tipos de vehículo que puede aceptar un estacionamiento. */
export const VEHICULOS = Object.freeze({
  car: { nombre: 'Auto', icono: 'fa-car' },
  motorcycle: { nombre: 'Moto', icono: 'fa-motorcycle' },
  bicycle: { nombre: 'Bicicleta', icono: 'fa-bicycle' },
  scooter: { nombre: 'Scooter', icono: 'fa-person-biking' },
});

/** ['car', 'bicycle'] → "Auto, Bicicleta" */
export const nombresDeVehiculos = (tipos) =>
  (tipos?.length ? tipos : ['car']).map((t) => VEHICULOS[t]?.nombre ?? t).join(', ');
