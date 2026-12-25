import { useEffect, useState } from 'react';

/** Hora actual, que se actualiza sola. Sirve para lo que cambia con el paso del tiempo. */
export function useAhora(cadaMs = 30_000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), cadaMs);
    return () => clearInterval(reloj);
  }, [cadaMs]);
  return ahora;
}
