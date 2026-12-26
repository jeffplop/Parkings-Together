import Form from 'next/form';
import Link from 'next/link';
import EnElMapa from '../src/components/inicio/EnElMapa';
import Escena from '../src/components/inicio/Escena';
import Ganancias from '../src/components/inicio/Ganancias';
import Opiniones from '../src/components/inicio/Opiniones';
import s from '../src/components/inicio/inicio.module.css';
import Preguntas from '../src/components/ui/Preguntas';
import ui from '../src/components/ui/ui.module.css';
import { PREGUNTAS } from '../src/lib/preguntas';
import { CONTACTO, NOMBRE, SITIO } from '../src/lib/sitio';

export const metadata = { alternates: { canonical: '/' } };

const PASOS = [
  ['Dinos a dónde vas', 'Ves lo que hay cerca, cuántos minutos se camina y el total por toda tu estadía.'],
  ['Elige la hora y la plaza', 'La guardamos cinco minutos a tu nombre mientras terminas de reservar.'],
  ['Paga con tarjeta o en efectivo', 'Con Webpay queda confirmada al instante. En efectivo, cuando el anfitrión acepta.'],
  ['Llega y muestra tu código', 'Recibes la dirección exacta y un comprobante con QR que el anfitrión revisa en su teléfono.'],
];

const DATOS_ESTRUCTURADOS = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'Organization', '@id': `${SITIO}/#organizacion`, name: NOMBRE, url: SITIO, logo: `${SITIO}/icon-512.png`, email: CONTACTO, areaServed: { '@type': 'Country', name: 'Chile' } },
    { '@type': 'WebSite', name: NOMBRE, url: SITIO, inLanguage: 'es-CL', publisher: { '@id': `${SITIO}/#organizacion` } },
    { '@type': 'FAQPage', mainEntity: PREGUNTAS.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ],
};

export default function Portada() {
  return (
    <div className={s.portada}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(DATOS_ESTRUCTURADOS) }} />

      <section className={s.entrada}>
        <div>
          <h1>Estaciona sin dar vueltas. <span>Gana con tu espacio.</span></h1>
          <p>Reserva por hora el estacionamiento de un vecino cerca de donde vas, o arrienda el tuyo mientras no lo usas.</p>
          <Form action="/mapa" role="search" className={s.buscador}>
            <label htmlFor="destino">¿A dónde vas?</label>
            <div>
              <input id="destino" name="destino" type="search" placeholder="Calle, comuna o lugar" minLength={3} maxLength={120} autoComplete="off" required />
              <button type="submit" className={`${ui.boton} ${ui.primario}`}>Buscar</button>
            </div>
          </Form>
          <Link href="/mapa" className={s.cerca}><i className="fa-solid fa-location-crosshairs" aria-hidden="true"></i> Buscar cerca de donde estoy</Link>
        </div>
        <Escena />
      </section>

      <EnElMapa />

      <section className={s.seccion} aria-labelledby="como-funciona">
        <h2 id="como-funciona">Así se reserva</h2>
        <ol className={s.pasos}>
          {PASOS.map(([titulo, texto]) => (
            <li key={titulo}>
              <h3>{titulo}</h3>
              <p>{texto}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={`${s.seccion} ${s.anfitriones}`} aria-labelledby="anfitriones">
        <div>
          <h2 id="anfitriones">¿Tu estacionamiento pasa vacío?</h2>
          <p>Arriéndalo las horas que no lo usas. Publicar es gratis y toma unos minutos.</p>
          <ul>
            <li>Tú pones el precio, y te sugerimos uno según lo que cobran cerca.</li>
            <li>Lo pausas cuando lo necesites.</li>
            <li>La dirección exacta la ve solo quien ya reservó.</li>
          </ul>
        </div>
        <Ganancias />
      </section>

      <section className={`${s.seccion} ${s.accesibles}`} aria-labelledby="accesibles">
        <i className="fa-solid fa-wheelchair" aria-hidden="true"></i>
        <div>
          <h2 id="accesibles">Plazas con acceso para movilidad reducida</h2>
          <p>Van marcadas en el mapa, y puedes dejar guardado que solo quieres ver esas.</p>
        </div>
        <Link href="/mapa?pmr=1" className={`${ui.boton} ${ui.secundario}`}>Ver las accesibles</Link>
      </section>

      <Opiniones />

      <section className={`${s.seccion} ${s.preguntas}`} aria-labelledby="preguntas">
        <h2 id="preguntas">Antes de reservar</h2>
        <div><Preguntas preguntas={PREGUNTAS} /></div>
      </section>
    </div>
  );
}
