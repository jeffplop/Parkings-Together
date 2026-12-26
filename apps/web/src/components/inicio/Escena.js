import s from './inicio.module.css';

const ARRIBA = [[24, '#3a4a66'], [104, '#2c3b55'], [184, '#475873'], [352, '#33435e'], [432, '#3f506c'], [512, '#2c3b55']];
const ABAJO = [[-18, '#2c3b55'], [64, '#475873'], [146, '#33435e'], [228, '#3a4a66'], [310, '#2c3b55'], [392, '#475873'], [474, '#33435e']];
const ARBOLES = [[52, 226, 20], [196, 214, 15], [404, 222, 17], [530, 214, 22], [120, 452, 18], [330, 462, 24], [500, 448, 16]];
/** Hasta la entrada de la plaza. El auto sigue hasta el fondo: ver `.auto` en inicio.module.css. */
const RECORRIDO = 'M-40 319H236Q296 319 296 259V240';

/** Un auto visto desde arriba, con el centro en (0, 0) y mirando a la derecha. */
function Auto({ color }) {
  return (
    <>
      <rect x="-33" y="-14" width="66" height="28" rx="9" fill={color} />
      <rect x="5" y="-10" width="11" height="20" rx="4" fill="#0b1220" opacity="0.6" />
      <rect x="-24" y="-9" width="8" height="18" rx="3" fill="#0b1220" opacity="0.6" />
    </>
  );
}

function Techo({ x, y, ancho, alto }) {
  return (
    <>
      <rect x={x} y={y} width={ancho} height={alto} rx="4" fill="#1d2d48" />
      <rect x={x} y={y} width={ancho} height={alto / 2} rx="4" fill="#253858" />
      <path d={`M${x} ${y + alto / 2}h${ancho}`} stroke="#33496d" strokeWidth="2" />
    </>
  );
}

function Etiqueta({ className, punto, children }) {
  return (
    <g className={className}>
      <rect x="196" y="30" width="200" height="42" rx="21" fill="#f8fafc" />
      <circle cx="220" cy="51" r="6" fill={punto} />
      <text x="236" y="57" fill="#0f172a" fontSize="17" fontWeight="700">{children}</text>
    </g>
  );
}

/** La calle llena y, detrás del portón de un vecino, una plaza libre. */
export default function Escena() {
  return (
    <svg viewBox="0 0 560 500" className={s.escena} aria-hidden="true">
      <defs>
        <clipPath id="escena-borde"><rect width="560" height="500" rx="28" /></clipPath>
      </defs>
      <g clipPath="url(#escena-borde)">
        <rect width="560" height="500" fill="#0e1a30" />
        <Techo x={30} y={28} ancho={176} alto={158} />
        <Techo x={392} y={96} ancho={140} alto={96} />
        <rect x="232" y="12" width="128" height="252" fill="#172740" />
        <path d="M228 0V250M364 0V250" stroke="#33496d" strokeWidth="5" />
        <rect x="258" y="90" width="76" height="136" rx="8" fill="rgba(251, 191, 36, 0.12)" stroke="#fbbf24" strokeWidth="3" strokeDasharray="9 7" />
        <text x="296" y="177" textAnchor="middle" fill="#fbbf24" fontSize="52" fontWeight="800">P</text>

        <path d="M0 250H560V414H0Z" fill="#1a2742" />
        <path d="M0 257H252M340 257H560M0 407H560" stroke="#2c3e5e" strokeWidth="14" />
        <path d="M10 339H560" stroke="#52658a" strokeWidth="3" strokeDasharray="24 20" />
        <Techo x={176} y={440} ancho={124} alto={90} />
        <Techo x={360} y={436} ancho={118} alto={90} />
        <Techo x={-20} y={438} ancho={112} alto={90} />
        {ARBOLES.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#14532d" stroke="#1b6b3a" strokeWidth="3" />)}

        {ARRIBA.map(([x, color]) => <g key={x} transform={`translate(${x + 14} 286)`}><Auto color={color} /></g>)}
        {ABAJO.map(([x, color]) => <g key={x} transform={`translate(${x + 14} 383) rotate(180)`}><Auto color={color} /></g>)}

        <path d={RECORRIDO} fill="none" stroke="#fbbf24" strokeWidth="4" strokeDasharray="2 11" strokeLinecap="round" />
        <g className={s.auto}><Auto color="#3b82f6" /></g>
        <Etiqueta className={s.libre} punto="#16a34a">$1.500 la hora</Etiqueta>
        <Etiqueta className={s.tuya} punto="#2563eb">Tuya hasta las 20</Etiqueta>
      </g>
    </svg>
  );
}
