'use client';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { supabase } from '@parkings/supabase-db';

const LandingMap = dynamic(() => import('../src/components/LandingMap'), {
  ssr: false,
  loading: () => (
    <div className="landing-map-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#64748b', fontSize: '0.9rem' }}>
      Cargando mapa…
    </div>
  ),
});

function useCountUp(target, duration = 1800) {
  const [value, setValue] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    if (!target || started.current) return;
    started.current = true;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / duration, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(ease * target));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [target, duration]);
  return value;
}

const FAQ = [
  { q: '¿Cuánto cuesta reservar una plaza?', a: 'El precio lo fija cada propietario según la zona y el horario. Lo ves siempre antes de confirmar, sin costos ocultos ni sorpresas al llegar.' },
  { q: '¿Cómo publico mi estacionamiento?', a: 'Creas tu cuenta gratis, registras tu plaza con su ubicación, precio y horarios disponibles, y empiezas a recibir reservas. Tú mantienes el control de cuándo está disponible.' },
  { q: '¿La reserva queda garantizada?', a: 'Sí. Al confirmar, la plaza se bloquea de inmediato a tu nombre durante el horario que reservaste, así no llegas y te encuentras con que ya no está.' },
  { q: '¿Hay plazas para personas con movilidad reducida?', a: 'Sí. Puedes filtrar por plazas accesibles para personas con movilidad reducida (PMR) al buscar en el mapa.' },
  { q: '¿Cómo se paga?', a: 'El pago se realiza en línea de forma segura mediante Webpay (Transbank), el estándar de pagos en Chile.' },
  { q: '¿En qué parte de Chile funciona?', a: 'La cobertura crece con la comunidad. Ya hay plazas activas en varias comunas y puedes buscar directamente por tu ubicación para ver lo que tienes cerca.' },
];

export default function HomePage() {
  const router = useRouter();
  const [gpsLoading, setGpsLoading] = useState(false);
  const [stats, setStats] = useState({ spots: 0, comunas: 0, rating: 0 });
  const [estHours, setEstHours] = useState(4);
  const [estPrice, setEstPrice] = useState(1500);
  const estMonthly = estHours * estPrice * 26; // ~26 días con uso al mes
  const [reviews, setReviews] = useState([]);

  useEffect(() => {
    supabase
      .rpc('obtener_resenas_destacadas', { p_limit: 6 })
      .then(({ data }) => { if (Array.isArray(data)) setReviews(data); })
      .catch(() => {}); // si la función aún no está aplicada, la sección simplemente no se muestra
  }, []);

  useEffect(() => {
    supabase
      .from('estacionamientos')
      .select('id, comuna, rating')
      .eq('activo', true)
      .then(({ data }) => {
        if (!data) return;
        const comunasUnicas = new Set(data.map(e => e.comuna).filter(Boolean)).size;
        // Promedio REAL de valoración (solo plazas con rating > 0). Sin dato hardcodeado.
        const conRating = data.filter(e => Number(e.rating) > 0);
        const promedio = conRating.length
          ? conRating.reduce((a, e) => a + Number(e.rating), 0) / conRating.length
          : 0;
        setStats({ spots: data.length, comunas: comunasUnicas, rating: promedio });
      });
  }, []);

  const totalSpots   = useCountUp(stats.spots);
  const totalComunas = useCountUp(stats.comunas);

  const handleGPS = () => {
    if (!navigator.geolocation) { router.push('/mapa'); return; }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => router.push(`/mapa?lat=${pos.coords.latitude.toFixed(6)}&lng=${pos.coords.longitude.toFixed(6)}`),
      () => { setGpsLoading(false); router.push('/mapa'); },
      { timeout: 6000 }
    );
  };

  return (
    <div className="landing-wrapper">
      <div className="cyber-grid-bg"></div>

      <section className="hero-section">
        <div className="hero-content">
          <h1 className="hero-title">
            Estaciona sin dar vueltas.<br />
            <span className="accent">Gana con tu espacio.</span>
          </h1>
          <p className="hero-description">
            Encuentra una plaza cerca y resérvala en segundos, o publica la tuya y
            genera ingresos con un espacio que hoy pasa vacío. En tu barrio, entre vecinos.
          </p>
          <div className="hero-actions">
            <button onClick={handleGPS} className="btn-cyber-primary btn-gps-hero" disabled={gpsLoading}>
              {gpsLoading
                ? <><i className="fa-solid fa-circle-notch fa-spin" style={{ marginRight: '10px' }}></i>Buscando...</>
                : <><i className="fa-solid fa-location-crosshairs" style={{ marginRight: '10px' }}></i>Buscar cerca de mi</>
              }
            </button>
            <Link href="/auth" className="btn-cyber-secondary">
              <i className="fa-solid fa-user-plus" style={{ marginRight: '10px' }}></i>
              Registrarme gratis
            </Link>
          </div>

          {stats.spots > 0 && (
            <div className="live-stats">
              <div className="stat-chip">
                <span className="stat-dot green"></span>
                <span className="stat-num">{totalSpots}</span>
                <span className="stat-label">plazas activas</span>
              </div>
              <div className="stat-divider"></div>
              <div className="stat-chip">
                <span className="stat-dot blue"></span>
                <span className="stat-num">{totalComunas}</span>
                <span className="stat-label">comunas</span>
              </div>
              {stats.rating > 0 && (
                <>
                  <div className="stat-divider"></div>
                  <div className="stat-chip">
                    <span className="stat-dot purple"></span>
                    <span className="stat-num">{stats.rating.toFixed(1)} ★</span>
                    <span className="stat-label">valoración</span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="map-scene">
            <svg viewBox="0 0 420 420" className="map-svg" role="img" aria-label="Mapa con plazas de estacionamiento disponibles">
              <defs>
                <radialGradient id="mapGlow" cx="52%" cy="36%" r="65%">
                  <stop offset="0%" stopColor="#16223c" />
                  <stop offset="100%" stopColor="#0a1120" />
                </radialGradient>
              </defs>
              {/* base del mapa */}
              <rect x="8" y="8" width="404" height="404" rx="30" fill="url(#mapGlow)" stroke="rgba(255,255,255,0.07)" />
              {/* manzanas */}
              <g fill="rgba(255,255,255,0.025)">
                <rect x="28" y="28" width="96" height="96" rx="8" />
                <rect x="300" y="28" width="92" height="96" rx="8" />
                <rect x="28" y="300" width="96" height="92" rx="8" />
                <rect x="320" y="320" width="72" height="72" rx="8" />
              </g>
              {/* calles */}
              <g stroke="#1b2740" strokeWidth="24" strokeLinecap="round">
                <line x1="8" y1="160" x2="412" y2="160" />
                <line x1="160" y1="8" x2="160" y2="412" />
                <line x1="300" y1="140" x2="300" y2="412" />
                <line x1="160" y1="290" x2="412" y2="290" />
              </g>
              {/* líneas pintadas de la calle */}
              <g stroke="rgba(148,163,184,0.35)" strokeWidth="2" strokeDasharray="10 12" strokeLinecap="round">
                <line x1="8" y1="160" x2="412" y2="160" />
                <line x1="160" y1="8" x2="160" y2="412" />
              </g>
              {/* ruta hacia la plaza */}
              <path className="route" d="M196 404 C196 350 196 320 230 300 C262 282 232 236 232 210"
                    fill="none" stroke="#f59e0b" strokeWidth="4" strokeDasharray="2 10" strokeLinecap="round" />
              {/* tú estás aquí */}
              <circle cx="196" cy="404" r="7" fill="#3b82f6" stroke="#0a1120" strokeWidth="2.5" />
              <circle className="here-ring" cx="196" cy="404" r="7" fill="none" stroke="#3b82f6" strokeWidth="2" />
              {/* pin ocupado 1 */}
              <g transform="translate(96 96)">
                <path d="M20 3 C10 3 2 11 2 22 C2 35 20 50 20 50 C20 50 38 35 38 22 C38 11 30 3 20 3 Z" fill="#334155" stroke="#0a1120" strokeWidth="2.5" />
                <circle cx="20" cy="21" r="8" fill="#0a1120" />
                <text x="20" y="25.5" textAnchor="middle" fontSize="12" fontWeight="900" fill="#64748b">P</text>
              </g>
              {/* pin ocupado 2 */}
              <g transform="translate(316 232)">
                <path d="M20 3 C10 3 2 11 2 22 C2 35 20 50 20 50 C20 50 38 35 38 22 C38 11 30 3 20 3 Z" fill="#334155" stroke="#0a1120" strokeWidth="2.5" />
                <circle cx="20" cy="21" r="8" fill="#0a1120" />
                <text x="20" y="25.5" textAnchor="middle" fontSize="12" fontWeight="900" fill="#64748b">P</text>
              </g>
              {/* plaza disponible (destacada) */}
              <circle className="pulse-ring" cx="232" cy="188" r="15" fill="none" stroke="#f59e0b" strokeWidth="2.5" />
              <g transform="translate(208 150)">
                <path d="M24 3 C12 3 3 12 3 25 C3 41 24 62 24 62 C24 62 45 41 45 25 C45 12 36 3 24 3 Z" fill="#f59e0b" stroke="#0a1120" strokeWidth="3" />
                <circle cx="24" cy="25" r="11" fill="#0a1120" />
                <text x="24" y="30.5" textAnchor="middle" fontSize="15" fontWeight="900" fill="#fbbf24">P</text>
              </g>
              {/* etiqueta de precio */}
              <g transform="translate(250 130)">
                <rect width="96" height="34" rx="10" fill="#0a1120" stroke="#f59e0b" strokeWidth="1.5" />
                <circle cx="17" cy="17" r="4" fill="#34d399" />
                <text x="56" y="22" textAnchor="middle" fontSize="13.5" fontWeight="800" fill="#fde68a">$1.500/h</text>
              </g>
            </svg>
          </div>
        </div>
      </section>

      <section className="features-grid">
        <div className="glass-panel feature-card">
          <div className="f-icon"><i className="fa-solid fa-coins"></i></div>
          <h3>Gana dinero con tu espacio</h3>
          <p>Convierte tu estacionamiento disponible en ingresos adicionales de forma simple y segura. Tú pones el precio y los horarios.</p>
        </div>
        <div className="glass-panel feature-card">
          <div className="f-icon"><i className="fa-solid fa-magnifying-glass-location"></i></div>
          <h3>Encuentra plaza rápidamente</h3>
          <p>Reserva una plaza en segundos y evita perder tiempo buscando dónde estacionar. Filtra por zona, precio y disponibilidad.</p>
        </div>
        <div className="glass-panel feature-card">
          <div className="f-icon"><i className="fa-solid fa-shield-halved"></i></div>
          <h3>Comunidad confiable</h3>
          <p>Perfiles verificados y sistema de reseñas para una experiencia segura y transparente, tanto para conductores como arrendadores.</p>
        </div>
      </section>

      <section className="earn-section" aria-labelledby="earn-title">
        <div className="earn-card">
          <div className="earn-copy">
            <span className="earn-kicker"><i className="fa-solid fa-sack-dollar"></i> Para arrendadores</span>
            <h2 id="earn-title">¿Cuánto podrías ganar con tu plaza?</h2>
            <p className="earn-lead">Ese espacio que hoy pasa vacío puede generarte ingresos. Mueve los controles y mira el estimado.</p>

            <div className="earn-field">
              <label htmlFor="est-hours">Horas disponibles al día <b>{estHours} h</b></label>
              <input id="est-hours" type="range" min="1" max="12" value={estHours}
                     onChange={(e) => setEstHours(Number(e.target.value))} aria-valuetext={`${estHours} horas`} />
            </div>
            <div className="earn-field">
              <label htmlFor="est-price">Precio por hora <b>${estPrice.toLocaleString('es-CL')}</b></label>
              <input id="est-price" type="range" min="500" max="3000" step="100" value={estPrice}
                     onChange={(e) => setEstPrice(Number(e.target.value))} aria-valuetext={`${estPrice} pesos`} />
            </div>
          </div>

          <div className="earn-result" role="status" aria-live="polite">
            <span className="earn-result-label">Ingreso mensual estimado</span>
            <span className="earn-amount">${estMonthly.toLocaleString('es-CL')}</span>
            <span className="earn-note">según disponibilidad y demanda de tu zona</span>
            <Link href="/auth" className="btn-cyber-primary earn-cta"
                  style={{ background: 'linear-gradient(135deg,#d97706,#b45309)', boxShadow: '0 6px 18px rgba(245,158,11,0.38)', textTransform: 'none' }}>
              <i className="fa-solid fa-plus"></i>&nbsp;Publicar mi plaza
            </Link>
          </div>
        </div>
      </section>

      <section className="how-section" aria-labelledby="how-title">
        <h2 id="how-title">¿Cómo funciona?</h2>
        <ol className="route-steps">
          {[
            { icon: 'fa-location-crosshairs', title: 'Ubicación', desc: 'Activa tu ubicación desde el inicio o busca directamente en el mapa.' },
            { icon: 'fa-hand-pointer',        title: 'Elige',     desc: 'Selecciona la plaza que mejor calce con tu horario y tu presupuesto.' },
            { icon: 'fa-lock',                title: 'Reserva',   desc: 'Confirma en segundos. Tu plaza queda bloqueada de inmediato.' },
            { icon: 'fa-flag-checkered',      title: 'Llega',     desc: 'Recibe la dirección navegable y llega sin dar una sola vuelta.' },
          ].map((s, i) => (
            <li key={i} className="route-step">
              <div className="route-dot">
                <i className={`fa-solid ${s.icon}`} aria-hidden="true"></i>
                <span className="route-num">{i + 1}</span>
              </div>
              <h4>{s.title}</h4>
              <p>{s.desc}</p>
            </li>
          ))}
        </ol>
        <div className="how-cta">
          <button onClick={handleGPS} className="btn-cyber-primary" disabled={gpsLoading}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', border: 'none' }}>
            <i className="fa-solid fa-location-crosshairs"></i>
            {gpsLoading ? 'Obteniendo ubicación...' : 'Explorar estacionamientos'}
          </button>
        </div>
      </section>

      <section className="livemap-section" aria-labelledby="livemap-title">
        <div className="livemap-head">
          <span className="faq-kicker">En vivo</span>
          <h2 id="livemap-title">Plazas disponibles ahora mismo</h2>
          <p>Estas son plazas reales publicadas por la comunidad. Explora el mapa, o entra para reservar la que te sirva.</p>
        </div>
        <LandingMap />
        <div className="map-legend" aria-hidden="true">
          <span className="legend-item"><span className="legend-pin amber"></span> Plaza disponible</span>
          <span className="legend-item"><span className="legend-pin blue"></span> Accesible PMR <i className="fa-solid fa-wheelchair"></i></span>
        </div>
        <div className="livemap-cta">
          <button onClick={handleGPS} className="btn-cyber-primary" disabled={gpsLoading}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', border: 'none', cursor: 'pointer' }}>
            <i className="fa-solid fa-location-crosshairs"></i>
            {gpsLoading ? 'Obteniendo ubicación...' : 'Ver plazas cerca de mí'}
          </button>
          <Link href="/mapa" className="btn-cyber-secondary">Ver el mapa completo</Link>
        </div>
      </section>

      <section className="pmr-section" aria-labelledby="pmr-title">
        <div className="pmr-banner">
          <div className="pmr-icon"><i className="fa-solid fa-wheelchair" aria-hidden="true"></i></div>
          <div className="pmr-text">
            <h3 id="pmr-title">Accesibilidad para movilidad reducida</h3>
            <p>Las plazas aptas para personas con movilidad reducida (PMR) van marcadas y se pueden filtrar en el mapa. Estacionar accesible no debería ser una lotería.</p>
          </div>
          <Link href="/mapa" className="btn-cyber-secondary pmr-cta">Ver plazas PMR</Link>
        </div>
      </section>

      {reviews.length > 0 && (
        <section className="reviews-section" aria-labelledby="reviews-title">
          <div className="reviews-head">
            <span className="faq-kicker">La comunidad</span>
            <h2 id="reviews-title">Lo que dicen quienes ya reservaron</h2>
          </div>
          <div className="reviews-grid">
            {reviews.map((rv) => (
              <figure key={rv.id} className="review-card">
                <div className="review-stars" aria-label={`${rv.calificacion} de 5 estrellas`}>
                  {'★'.repeat(rv.calificacion)}
                  <span className="review-stars-dim">{'★'.repeat(Math.max(0, 5 - rv.calificacion))}</span>
                </div>
                <blockquote>{rv.comentario}</blockquote>
                <figcaption>
                  <span className="review-author">{rv.autor_nombre || 'Usuario'}</span>
                  {(rv.estacionamiento_nombre || rv.comuna) && (
                    <span className="review-meta">
                      {[rv.estacionamiento_nombre, rv.comuna].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="faq-section" aria-labelledby="faq-title">
        <div className="faq-head">
          <span className="faq-kicker">Preguntas frecuentes</span>
          <h2 id="faq-title">Lo que la gente nos pregunta antes de empezar</h2>
        </div>
        <div className="faq-list">
          {FAQ.map((item, i) => (
            <details key={i} className="faq-item">
              <summary>
                {item.q}
                <i className="fa-solid fa-plus faq-plus" aria-hidden="true"></i>
              </summary>
              <div className="faq-answer"><p>{item.a}</p></div>
            </details>
          ))}
        </div>
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: FAQ.map((f) => ({
              '@type': 'Question',
              name: f.q,
              acceptedAnswer: { '@type': 'Answer', text: f.a },
            })),
          }),
        }}
      />

      <footer className="landing-footer">
        <div className="footer-top">
          <div className="footer-brand">
            <span className="footer-logo">Parkings<b>Together</b></span>
            <p>Estacionamientos compartidos en Chile. Encuentra plaza o gana con la tuya, entre vecinos.</p>
          </div>
          <nav className="footer-nav" aria-label="Enlaces del pie de página">
            <div className="footer-col">
              <h4>Plataforma</h4>
              <Link href="/mapa">Buscar plaza</Link>
              <Link href="/ranking">Ranking</Link>
              <Link href="/premium">Premium</Link>
              <Link href="/auth">Ingresar</Link>
            </div>
            <div className="footer-col">
              <h4>Legal</h4>
              <Link href="/privacidad">Privacidad</Link>
              <Link href="/terminos">Términos</Link>
            </div>
          </nav>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Parkings Together · Plataforma de estacionamientos compartidos</span>
          <span className="sub">Dareko</span>
        </div>
      </footer>

      <style jsx>{`
        .landing-wrapper { min-height: 100vh; display: flex; flex-direction: column; align-items: center; position: relative; overflow: hidden; }
        .cyber-grid-bg { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background-image: radial-gradient(rgba(59, 130, 246, 0.15) 1px, transparent 1px); background-size: 40px 40px; z-index: -1; opacity: 0.5; mask-image: linear-gradient(to bottom, black 40%, transparent 100%); -webkit-mask-image: linear-gradient(to bottom, black 40%, transparent 100%); }
        .hero-section { display: flex; align-items: center; justify-content: space-between; padding: 100px 5%; width: 100%; max-width: 1300px; gap: 50px; flex: 1; }
        .hero-content { flex: 1; text-align: left; animation: slideRight 0.8s ease-out; }
        .hero-title { font-size: 4rem; line-height: 1.1; font-weight: 900; color: white; margin-bottom: 25px; letter-spacing: -1px; }
        .hero-title .accent { position: relative; color: #ffffff; display: inline-block; z-index: 0; }
        .hero-title .accent::after { content: ''; position: absolute; left: -4px; right: -4px; bottom: 8px; height: 0.42em; z-index: -1; background: #f59e0b; opacity: 0.42; border-radius: 4px; transform: rotate(-1.1deg); }
        .hero-description { font-size: 1.2rem; color: #94a3b8; max-width: 550px; line-height: 1.7; margin-bottom: 45px; }
        .hero-actions { display: flex; gap: 20px; flex-wrap: wrap; }
        .btn-gps-hero:disabled { opacity: 0.7; cursor: not-allowed; }
        .live-stats { display: flex; align-items: center; gap: 14px; margin-top: 32px; padding: 12px 20px; background: rgba(15,23,42,0.7); border: 1px solid rgba(255,255,255,0.07); border-radius: 14px; backdrop-filter: blur(8px); width: fit-content; animation: fadeUp 0.6s 0.4s ease-out both; }
        .stat-chip { display: flex; align-items: center; gap: 8px; }
        .stat-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
        .stat-dot.green  { background: #10b981; box-shadow: 0 0 6px #10b981; animation: blink 2s infinite; }
        .stat-dot.blue   { background: #3b82f6; box-shadow: 0 0 6px #3b82f6; animation: blink 2s 0.6s infinite; }
        .stat-dot.purple { background: #a78bfa; box-shadow: 0 0 6px #a78bfa; animation: blink 2s 1.2s infinite; }
        .stat-num   { font-size: 1.1rem; font-weight: 900; color: #f8fafc; letter-spacing: -0.5px; }
        .stat-label { font-size: 0.75rem; color: #64748b; font-weight: 500; }
        .stat-divider { width: 1px; height: 24px; background: rgba(255,255,255,0.08); }
        .hero-visual { flex: 1; display: flex; align-items: center; justify-content: center; position: relative; height: 450px; animation: scaleUp 1s ease-out; }
        .map-scene { position: relative; width: 400px; max-width: 100%; filter: drop-shadow(0 28px 55px rgba(0,0,0,0.55)); animation: floaty 7s ease-in-out infinite; }
        .map-svg { width: 100%; height: auto; display: block; overflow: visible; }
        .map-svg text { font-family: 'Outfit','Inter',sans-serif; }
        .pulse-ring { transform-box: fill-box; transform-origin: center; animation: ringPulse 2.6s ease-out infinite; }
        .here-ring { transform-box: fill-box; transform-origin: center; animation: ringPulse 2.6s 1.3s ease-out infinite; }
        .route { animation: dashMove 1s linear infinite; }
        .features-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 30px; width: 100%; max-width: 1200px; padding: 0 5% 60px; position: relative; z-index: 5; }
        .feature-card { padding: 40px 30px; text-align: left; transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275); background: rgba(15, 23, 42, 0.6); border-radius: 24px; border: 1px solid rgba(255,255,255,0.05); overflow: hidden; position: relative; }
        .feature-card::before { content: ''; position: absolute; top: 0; left: 0; width: 100%; height: 4px; background: linear-gradient(90deg, var(--primary), #f59e0b); transform: scaleX(0); transform-origin: left; transition: transform 0.4s; }
        .feature-card:hover { transform: translateY(-15px); border-color: rgba(59, 130, 246, 0.3); box-shadow: 0 20px 40px rgba(0,0,0,0.4); }
        .feature-card:hover::before { transform: scaleX(1); }
        .f-icon { width: 60px; height: 60px; background: rgba(59, 130, 246, 0.1); border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 1.8rem; color: #60a5fa; margin-bottom: 25px; border: 1px solid rgba(59, 130, 246, 0.2); }
        .feature-card h3 { margin-bottom: 15px; font-weight: 800; font-size: 1.2rem; color: white; }
        .feature-card p { color: #94a3b8; font-size: 0.95rem; line-height: 1.6; }
        /* Calculador de ingresos */
        .earn-section { width: 100%; max-width: 1040px; padding: 10px 5% 80px; position: relative; z-index: 5; }
        .earn-card { display: grid; grid-template-columns: 1.25fr 1fr; border-radius: 26px; overflow: hidden; border: 1px solid rgba(245,158,11,0.2); background: rgba(15,23,42,0.55); }
        .earn-copy { padding: 42px 40px; }
        .earn-kicker { display: inline-flex; align-items: center; gap: 8px; font-size: 0.76rem; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #fbbf24; margin-bottom: 14px; }
        .earn-copy h2 { color: #f8fafc; font-weight: 800; font-size: 1.7rem; line-height: 1.2; margin-bottom: 10px; }
        .earn-lead { color: #94a3b8; font-size: 0.95rem; line-height: 1.6; margin-bottom: 28px; max-width: 44ch; }
        .earn-field { margin-bottom: 22px; }
        .earn-field label { display: flex; justify-content: space-between; align-items: baseline; color: #cbd5e1; font-size: 0.9rem; font-weight: 600; margin-bottom: 10px; }
        .earn-field label b { color: #fbbf24; font-size: 1.05rem; font-weight: 800; }
        .earn-field input[type=range] { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 6px; background: linear-gradient(90deg, #f59e0b, rgba(245,158,11,0.15)); cursor: pointer; }
        .earn-field input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 22px; height: 22px; border-radius: 50%; background: #fbbf24; border: 3px solid #0a1120; box-shadow: 0 0 0 1px #f59e0b, 0 4px 12px rgba(245,158,11,0.5); cursor: pointer; transition: transform 0.15s; }
        .earn-field input[type=range]::-webkit-slider-thumb:hover { transform: scale(1.12); }
        .earn-field input[type=range]::-moz-range-thumb { width: 20px; height: 20px; border-radius: 50%; background: #fbbf24; border: 3px solid #0a1120; box-shadow: 0 0 0 1px #f59e0b; cursor: pointer; }
        .earn-field input[type=range]:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(245,158,11,0.4); }
        .earn-result { padding: 42px 34px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: radial-gradient(120% 120% at 50% 0%, rgba(245,158,11,0.15), rgba(15,23,42,0.1)); border-left: 1px solid rgba(245,158,11,0.18); }
        .earn-result-label { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 1px; color: #94a3b8; font-weight: 600; }
        .earn-amount { font-family: 'Outfit', sans-serif; font-size: 2.7rem; font-weight: 900; color: #fff; letter-spacing: -1.5px; margin: 8px 0 4px; line-height: 1; }
        .earn-note { font-size: 0.76rem; color: #64748b; margin-bottom: 22px; max-width: 24ch; line-height: 1.5; }
        .earn-cta { background: linear-gradient(135deg, #f59e0b, #d97706) !important; box-shadow: 0 4px 15px rgba(245,158,11,0.4) !important; text-transform: none !important; }

        /* Ruta de pasos */
        .how-section { width: 100%; max-width: 1040px; padding: 20px 5% 70px; position: relative; z-index: 5; text-align: center; }
        .how-section h2 { color: #f8fafc; font-weight: 800; font-size: 1.9rem; margin-bottom: 50px; }
        .route-steps { list-style: none; display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; position: relative; padding: 0; margin: 0; }
        .route-steps::before { content: ''; position: absolute; top: 34px; left: 12%; right: 12%; height: 3px; background-image: linear-gradient(90deg, rgba(245,158,11,0.55) 55%, transparent 0); background-size: 16px 3px; background-repeat: repeat-x; z-index: 0; }
        .route-step { position: relative; z-index: 1; padding: 0 6px; }
        .route-dot { width: 68px; height: 68px; border-radius: 50%; margin: 0 auto 18px; display: flex; align-items: center; justify-content: center; background: #0f1a30; border: 2px solid rgba(245,158,11,0.5); color: #fbbf24; font-size: 1.3rem; position: relative; box-shadow: 0 0 0 7px #0a0f1d; transition: transform 0.25s, border-color 0.25s; }
        .route-step:hover .route-dot { transform: translateY(-4px); border-color: #fbbf24; }
        .route-num { position: absolute; top: -4px; right: -4px; width: 24px; height: 24px; border-radius: 50%; background: #f59e0b; color: #0a0f1d; font-size: 0.72rem; font-weight: 900; display: flex; align-items: center; justify-content: center; border: 2px solid #0a0f1d; }
        .route-step h4 { color: #f8fafc; font-weight: 800; font-size: 1.02rem; margin-bottom: 7px; }
        .route-step p { color: #64748b; font-size: 0.86rem; line-height: 1.55; margin: 0; }
        .how-cta { margin-top: 48px; }
        .livemap-section { width: 100%; max-width: 1040px; padding: 20px 5% 80px; position: relative; z-index: 5; }
        .livemap-head { text-align: center; margin-bottom: 26px; }
        .livemap-head h2 { color: #f8fafc; font-weight: 800; font-size: 1.9rem; margin: 6px 0 8px; }
        .livemap-head p { color: #94a3b8; font-size: 0.97rem; line-height: 1.6; max-width: 54ch; margin: 0 auto; }
        .livemap-cta { display: flex; gap: 14px; justify-content: center; margin-top: 26px; flex-wrap: wrap; }
        .map-legend { display: flex; justify-content: center; gap: 24px; margin-top: 16px; flex-wrap: wrap; }
        .legend-item { display: inline-flex; align-items: center; gap: 8px; color: #94a3b8; font-size: 0.85rem; font-weight: 500; }
        .legend-item i { color: #60a5fa; font-size: 0.8rem; }
        .legend-pin { width: 13px; height: 13px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); border: 2px solid #0a1120; display: inline-block; }
        .legend-pin.amber { background: #f59e0b; }
        .legend-pin.blue { background: #3b82f6; }
        .pmr-section { width: 100%; max-width: 1100px; padding: 6px 5% 30px; position: relative; z-index: 5; }
        .pmr-banner { display: flex; align-items: center; gap: 22px; padding: 24px 28px; border-radius: 20px; background: linear-gradient(120deg, rgba(59,130,246,0.12), rgba(15,23,42,0.35)); border: 1px solid rgba(59,130,246,0.25); }
        .pmr-icon { flex-shrink: 0; width: 58px; height: 58px; border-radius: 16px; background: rgba(59,130,246,0.15); border: 1px solid rgba(59,130,246,0.3); display: flex; align-items: center; justify-content: center; color: #60a5fa; font-size: 1.55rem; }
        .pmr-text { flex: 1; }
        .pmr-text h3 { color: #f8fafc; font-weight: 800; font-size: 1.14rem; margin-bottom: 6px; }
        .pmr-text p { color: #94a3b8; font-size: 0.92rem; line-height: 1.6; margin: 0; }
        .pmr-cta { flex-shrink: 0; }
        @media (max-width: 640px) {
          .pmr-banner { flex-direction: column; text-align: center; }
          .pmr-cta { width: 100%; }
        }
        .reviews-section { width: 100%; max-width: 1100px; padding: 20px 5% 80px; position: relative; z-index: 5; }
        .reviews-head { text-align: center; margin-bottom: 34px; }
        .reviews-head h2 { color: #f8fafc; font-weight: 800; font-size: 1.9rem; margin-top: 6px; }
        .reviews-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 20px; }
        .review-card { background: rgba(15,23,42,0.5); border: 1px solid rgba(255,255,255,0.06); border-radius: 18px; padding: 26px 24px; display: flex; flex-direction: column; gap: 14px; margin: 0; transition: border-color 0.3s, transform 0.3s; }
        .review-card:hover { border-color: rgba(245,158,11,0.3); transform: translateY(-4px); }
        .review-stars { color: #f59e0b; font-size: 1rem; letter-spacing: 2px; }
        .review-stars-dim { color: rgba(255,255,255,0.15); }
        .review-card blockquote { color: #cbd5e1; font-size: 0.96rem; line-height: 1.65; margin: 0; flex: 1; }
        .review-card figcaption { display: flex; flex-direction: column; gap: 2px; border-top: 1px solid rgba(255,255,255,0.06); padding-top: 14px; }
        .review-author { color: #f8fafc; font-weight: 700; font-size: 0.92rem; }
        .review-meta { color: #64748b; font-size: 0.8rem; }
        .faq-section { width: 100%; max-width: 760px; padding: 20px 5% 90px; position: relative; z-index: 5; }
        .faq-head { margin-bottom: 36px; }
        .faq-kicker { display: inline-block; font-size: 0.78rem; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: var(--primary-light); margin-bottom: 10px; }
        .faq-head h2 { color: #f8fafc; font-weight: 800; font-size: 1.9rem; line-height: 1.25; }
        .faq-list { display: flex; flex-direction: column; gap: 2px; }
        .faq-item { border-bottom: 1px solid rgba(255,255,255,0.07); }
        .faq-item summary { list-style: none; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 22px 4px; font-weight: 700; font-size: 1.05rem; color: #e2e8f0; transition: color 0.2s; }
        .faq-item summary::-webkit-details-marker { display: none; }
        .faq-item summary:hover { color: #fff; }
        .faq-item summary:focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; border-radius: 6px; }
        .faq-plus { flex-shrink: 0; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; font-size: 0.8rem; color: var(--primary-light); border: 1px solid rgba(59,130,246,0.3); border-radius: 50%; transition: transform 0.3s ease, background 0.3s; }
        .faq-item[open] .faq-plus { transform: rotate(135deg); background: rgba(59,130,246,0.15); }
        .faq-answer { overflow: hidden; padding: 0 4px 22px; }
        .faq-answer p { color: #94a3b8; font-size: 0.98rem; line-height: 1.7; max-width: 62ch; margin: 0; }
        .faq-item[open] summary { color: #fff; }
        .faq-item[open] .faq-answer { animation: faqReveal 0.35s ease; }
        @keyframes faqReveal { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
        .landing-footer { margin-top: auto; width: 100%; border-top: 1px solid rgba(255,255,255,0.06); padding: 48px 5% 26px; color: #64748b; }
        .footer-top { max-width: 1100px; margin: 0 auto; display: flex; justify-content: space-between; gap: 40px; flex-wrap: wrap; padding-bottom: 30px; }
        .footer-brand { max-width: 300px; }
        .footer-logo { font-family: 'Outfit', sans-serif; font-weight: 800; font-size: 1.2rem; color: #e2e8f0; }
        .footer-logo b { color: var(--primary-light); font-weight: 800; }
        .footer-brand p { margin-top: 10px; font-size: 0.9rem; line-height: 1.6; color: #64748b; }
        .footer-nav { display: flex; gap: 56px; flex-wrap: wrap; }
        .footer-col { display: flex; flex-direction: column; gap: 10px; }
        .footer-col h4 { font-size: 0.76rem; text-transform: uppercase; letter-spacing: 1px; color: #94a3b8; font-weight: 700; margin-bottom: 4px; }
        .footer-col a { font-size: 0.9rem; color: #64748b; transition: color 0.2s; }
        .footer-col a:hover { color: #e2e8f0; }
        .footer-bottom { max-width: 1100px; margin: 0 auto; padding-top: 22px; border-top: 1px solid rgba(255,255,255,0.05); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 0.82rem; color: #475569; }
        .footer-bottom .sub { color: #334155; }
        @keyframes floaty      { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-12px); } }
        @keyframes ringPulse   { 0% { transform: scale(0.55); opacity: 0.9; } 100% { transform: scale(2.6); opacity: 0; } }
        @keyframes dashMove    { to { stroke-dashoffset: -24; } }
        @keyframes blink       { 0%,100% { opacity: 1; } 50% { opacity: 0.3; } }
        @keyframes slideRight  { from { opacity: 0; transform: translateX(-50px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes scaleUp     { from { opacity: 0; transform: scale(0.8); } to { opacity: 1; transform: scale(1); } }
        @keyframes fadeUp      { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @media (max-width: 1024px) {
          .hero-section { flex-direction: column; text-align: center; padding: 60px 5%; }
          .hero-content { text-align: center; display: flex; flex-direction: column; align-items: center; }
          .hero-title { font-size: 3rem; }
          .hero-visual { height: auto; margin-top: 30px; }
          .map-scene { width: 300px; }
          .features-grid { grid-template-columns: 1fr; }
          .live-stats { flex-wrap: wrap; justify-content: center; }
          .earn-card { grid-template-columns: 1fr; }
          .earn-result { border-left: none; border-top: 1px solid rgba(245,158,11,0.18); }
          .route-steps { grid-template-columns: repeat(2, 1fr); row-gap: 42px; }
          .route-steps::before { display: none; }
        }
        @media (max-width: 500px) {
          .hero-title { font-size: 2.2rem; }
          .hero-actions { flex-direction: column; width: 100%; }
          .earn-copy, .earn-result { padding: 32px 24px; }
          .earn-amount { font-size: 2.3rem; }
          .route-steps { grid-template-columns: 1fr; }
        }
        @media (prefers-reduced-motion: reduce) {
          .map-scene, .pulse-ring, .here-ring, .route, .stat-dot,
          .hero-content, .hero-visual, .live-stats, .cyber-grid-bg { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
