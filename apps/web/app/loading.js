import s from '../src/components/marco/mensaje.module.css';

export default function Cargando() {
  return <p className={s.cargando} role="status">Cargando…</p>;
}
