import s from './legal.module.css';

/** Tabla con la primera columna como encabezado de cada fila. */
export default function Tabla({ columnas, filas }) {
  return (
    <table className={s.tabla} role="table">
      <thead role="rowgroup">
        <tr role="row">{columnas.map((c) => <th key={c} role="columnheader" scope="col">{c}</th>)}</tr>
      </thead>
      <tbody role="rowgroup">
        {filas.map(([nombre, ...celdas]) => (
          <tr key={nombre} role="row">
            <th role="rowheader" scope="row">{nombre}</th>
            {celdas.map((texto, i) => <td key={columnas[i + 1]} role="cell" data-titulo={celdas.length > 1 ? columnas[i + 1] : undefined}>{texto}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
