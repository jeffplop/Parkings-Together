const nota = (n) => Number(n).toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Nota de 1 a 5 con estrellas. */
export default function Estrellas({ valor, tamano = '0.85rem' }) {
  return (
    <span role="img" aria-label={`${nota(valor)} de 5 estrellas`} style={{ display: 'inline-flex', gap: 2, fontSize: tamano }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={`fa-${n <= Math.round(valor) ? 'solid' : 'regular'} fa-star`} style={{ color: n <= Math.round(valor) ? '#fbbf24' : '#64748b' }} aria-hidden="true"></i>
      ))}
    </span>
  );
}

export { nota };
