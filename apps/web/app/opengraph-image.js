import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ImageResponse } from 'next/og';
import Logo from '../src/components/marco/Logo';
import { NOMBRE } from '../src/lib/sitio';

/** Lo que se ve al compartir el enlace en WhatsApp, X o LinkedIn. Se dibuja una vez, al compilar. */
export const alt = `${NOMBRE}: una calle llena de autos y, en la casa de un vecino, una plaza libre por $1.500 la hora`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const COLORES = ['#3a4a66', '#2c3b55', '#475873', '#33435e', '#3f506c'];

function auto(x, y, color) {
  return (
    <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
      <rect width="92" height="40" rx="13" fill={color} />
      <rect x="54" y="6" width="15" height="28" rx="5" fill="#0b1220" opacity="0.6" />
      <rect x="13" y="7" width="11" height="26" rx="4" fill="#0b1220" opacity="0.6" />
    </g>
  );
}

const techo = (x, y, ancho, alto) => (
  <g key={x}>
    <rect x={x} y={y} width={ancho} height={alto} rx="5" fill="#1d2d48" />
    <rect x={x} y={y} width={ancho} height={alto / 2} rx="5" fill="#253858" />
  </g>
);

export default async function ImagenParaCompartir() {
  // Outfit Bold con las letras del español (licencia OFL). next/og no lee las de next/font.
  const letra = await readFile(path.join(process.cwd(), 'src/letras/outfit-700.woff'));
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#020617', color: '#f8fafc', fontFamily: 'Outfit' }}>
        <div style={{ width: 660, padding: '64px 0 64px 68px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, fontSize: 36 }}>
            <Logo lado={60} />
            {NOMBRE}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: 82, lineHeight: 1.04, letterSpacing: -2 }}>
            <span>Estaciona sin dar vueltas.</span>
            <span style={{ color: '#fbbf24' }}>Gana con tu espacio.</span>
          </div>
          <div style={{ display: 'flex', fontSize: 28, color: '#a9b7cc' }}>Estacionamiento por hora, entre vecinos</div>
        </div>

        <div style={{ width: 540, height: 630, display: 'flex', position: 'relative' }}>
          <svg width="540" height="630" viewBox="0 0 540 630">
            <rect width="540" height="630" fill="#0e1a30" />
            {[techo(-30, 40, 180, 220), techo(394, 90, 200, 170), techo(60, 590, 180, 90), techo(330, 584, 170, 90)]}
            <rect x="180" y="0" width="184" height="330" fill="#172740" />
            <path d="M176 0V322M368 0V322" stroke="#33496d" strokeWidth="6" />
            <rect x="218" y="118" width="108" height="184" rx="10" fill="#fbbf24" fillOpacity="0.12" stroke="#fbbf24" strokeWidth="4" strokeDasharray="13 10" />
            <path d="M0 322H540V548H0Z" fill="#1a2742" />
            <path d="M0 331H206M338 331H540M0 539H540" stroke="#2c3e5e" strokeWidth="18" />
            <path d="M12 437H540" stroke="#52658a" strokeWidth="4" strokeDasharray="34 28" />
            {[-46, 62, 378, 486].map((x, i) => auto(x, 352, COLORES[i]))}
            {[-20, 90, 200, 310, 420].map((x, i) => auto(x, 484, COLORES[(i + 2) % 5]))}
          </svg>
          <div style={{ position: 'absolute', top: 166, left: 218, width: 108, display: 'flex', justifyContent: 'center', fontSize: 74, lineHeight: 1, color: '#fbbf24' }}>P</div>
          <div style={{ position: 'absolute', top: 36, left: 136, width: 272, height: 60, borderRadius: 30, background: '#f8fafc', color: '#0f172a', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, fontSize: 28 }}>
            <div style={{ width: 17, height: 17, borderRadius: 9, background: '#16a34a' }} />
            $1.500 la hora
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Outfit', data: letra, weight: 700 }] },
  );
}
