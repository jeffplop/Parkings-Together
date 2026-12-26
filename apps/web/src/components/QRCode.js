import { useMemo } from 'react';
import { encode } from 'uqr';

/** Código QR dibujado en el navegador: el contenido no pasa por ningún servicio externo. */
export default function QRCode({ value, size = 180, titulo = 'Código QR' }) {
  const { lado, trazo } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 4 });
    const cuadros = qr.data.flatMap((fila, y) => fila.map((negro, x) => (negro ? `M${x} ${y}h1v1h-1z` : '')));
    return { lado: qr.size, trazo: cuadros.join('') };
  }, [value]);

  return (
    <svg viewBox={`0 0 ${lado} ${lado}`} width={size} height={size} role="img" aria-label={titulo} shapeRendering="crispEdges">
      <rect width={lado} height={lado} fill="#fff" />
      <path d={trazo} fill="#000" />
    </svg>
  );
}
