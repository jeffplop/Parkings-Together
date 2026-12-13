import { ImageResponse } from 'next/og';

export const alt = 'Parkings Together — Encuentra y comparte estacionamientos en Chile';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          background: 'linear-gradient(135deg, #0a1120 0%, #111c33 60%, #0a1120 100%)',
          color: '#ffffff',
          padding: '72px',
          fontFamily: 'sans-serif',
        }}
      >
        {/* Columna de texto */}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div
              style={{
                width: '62px',
                height: '62px',
                borderRadius: '16px',
                background: '#3b82f6',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '40px',
                fontWeight: 900,
                marginRight: '18px',
              }}
            >
              P
            </div>
            <div style={{ fontSize: '34px', fontWeight: 800 }}>Parkings Together</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: '62px', fontWeight: 900, lineHeight: 1.08 }}>
              Estaciona sin dar vueltas.
            </div>
            <div style={{ display: 'flex', marginTop: '10px' }}>
              <div
                style={{
                  fontSize: '62px',
                  fontWeight: 900,
                  lineHeight: 1.08,
                  background: '#f59e0b',
                  color: '#1a1206',
                  padding: '2px 16px',
                  borderRadius: '10px',
                }}
              >
                Gana con tu espacio.
              </div>
            </div>
          </div>

          <div style={{ fontSize: '28px', color: '#94a3b8' }}>
            Reserva tu plaza en segundos · entre vecinos · Chile
          </div>
        </div>

        {/* Pin de mapa */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '300px' }}>
          <div style={{ display: 'flex', position: 'relative', width: '260px', height: '300px' }}>
            <svg width="260" height="300" viewBox="0 0 120 150" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ position: 'absolute', top: 0, left: 0 }}>
              <ellipse cx="60" cy="138" rx="34" ry="9" fill="rgba(245,158,11,0.18)" />
              <path
                d="M60 6 C32 6 10 28 10 56 C10 96 60 136 60 136 C60 136 110 96 110 56 C110 28 88 6 60 6 Z"
                fill="#f59e0b"
                stroke="#0a1120"
                strokeWidth="5"
              />
              <circle cx="60" cy="56" r="27" fill="#0a1120" />
            </svg>
            <div
              style={{
                position: 'absolute',
                top: '58px',
                left: '78px',
                width: '104px',
                height: '104px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '60px',
                fontWeight: 900,
                color: '#fbbf24',
              }}
            >
              P
            </div>
          </div>
        </div>
      </div>
    ),
    { ...size }
  );
}
