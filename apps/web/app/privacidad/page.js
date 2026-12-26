import Link from 'next/link';
import CambiarDecision from '../../src/components/legal/CambiarDecision';
import Documento, { Correo, Responsable } from '../../src/components/legal/Documento';
import Tabla from '../../src/components/legal/Tabla';
import { NOMBRE } from '../../src/lib/sitio';

export const metadata = {
  title: 'Política de privacidad',
  description: `Qué datos usa ${NOMBRE}, para qué, quién los ve y cómo los descargas o los borras.`,
  alternates: { canonical: '/privacidad' },
};

const EN_CORTO = [
  'No vendemos tus datos ni los usamos para publicidad.',
  'Los demás ven tu nombre y la inicial de tu apellido. Tu correo y tu teléfono, no.',
  'La dirección exacta de una casa la ve solo quien tiene una reserva confirmada ahí.',
  'El número de tu tarjeta lo ve solo Transbank.',
  'Descargas todo lo que guardamos y cierras tu cuenta desde tu perfil, sin pedir permiso.',
];

const DATOS = [
  ['Nombre, apellido y correo', 'Crear tu cuenta y dejarte recuperarla.', 'Los demás ven tu nombre y la inicial de tu apellido. Tu correo, solo nosotros.'],
  ['Contraseña', 'Entrar a tu cuenta.', 'Nadie. Se guarda de una forma que no permite leerla, ni a nosotros.'],
  ['Teléfono, si lo agregas', 'Llamarte si hay un problema con una reserva.', 'Solo nosotros.'],
  ['Foto de perfil, si la subes', 'Acompañar tus reseñas.', 'Cualquiera que las lea.'],
  ['Que necesitas plazas accesibles, si lo marcas', 'Mostrarte solo esas plazas al abrir el mapa.', 'Solo nosotros. Puede decir algo de tu salud: lo guardas si quieres y lo quitas cuando quieras.'],
  ['Vehículo y patente, si los agregas', 'Que el anfitrión reconozca tu auto.', 'El anfitrión de cada reserva donde los indicas.'],
  ['Estacionamientos que publicas', 'Que otros los encuentren y los reserven.', 'Cualquiera ve las fotos, el precio, la comuna y un punto a menos de 100 metros. La dirección, solo quien tiene una reserva confirmada.'],
  ['Reservas', 'Guardar tu plaza y resolver problemas.', 'Tú y la otra persona de la reserva. Quien lea tu código QR ve el horario, la plaza y el pago, sin tu nombre.'],
  ['Pagos: monto, fecha, autorización y últimos cuatro dígitos', 'Darte un comprobante y devolverte el dinero si corresponde.', 'Tú, nosotros y Transbank.'],
  ['Mensajes', 'Coordinar la reserva.', 'La persona con quien hablas.'],
  ['Reseñas y sus fotos', 'Ayudar a elegir a quien viene después.', 'Cualquiera, con tu nombre corto.'],
];

const PROVEEDORES = [
  ['Supabase', 'Guarda la base de datos, las cuentas y las fotos, en Estados Unidos.'],
  ['Vercel', 'Aloja el sitio, en Estados Unidos. Registra la dirección IP y la página de cada visita para operarlo y protegerlo.'],
  ['Transbank', 'Cobra los pagos con tarjeta en su propia página.'],
  ['Esri', 'Entrega las imágenes del mapa. Tu navegador se las pide directamente, así que ve tu dirección IP y la zona que miras.'],
  ['geojs.io e ipwho.is', 'Estiman tu ciudad por tu dirección IP, si no compartes tu ubicación o tu dispositivo tarda en darla.'],
  ['OpenStreetMap', 'Convierte una dirección en un punto del mapa. Le pregunta nuestro servidor, sin decirle quién eres.'],
];

const SECCIONES = [
  ['responsable', 'Quién responde por tus datos', <Responsable key="r" />],
  ['datos', 'Qué guardamos y quién lo ve', <Tabla key="d" columnas={['Dato', 'Para qué', 'Quién lo ve']} filas={DATOS} />],
  [
    'ubicacion',
    'Tu ubicación',
    <div key="u">
      <p>El mapa te pide permiso para usar el GPS. Si no lo das, o tarda, estima tu ciudad por tu dirección IP. En los dos casos puedes escribir a dónde vas y buscar igual.</p>
      <p>El mapa le manda a nuestro servidor el punto que estás mirando, para responder con lo que hay cerca. No lo guardamos en la base de datos ni lo asociamos a tu cuenta.</p>
    </div>,
  ],
  [
    'proveedores',
    'Con quién trabajamos',
    <div key="p">
      <Tabla columnas={['Servicio', 'Qué hace con tus datos']} filas={PROVEEDORES} />
      <p>Fuera de ellos, entregamos datos solo si una ley o un tribunal lo exige.</p>
    </div>,
  ],
  [
    'navegador',
    'Lo que queda en tu navegador',
    <div key="n">
      <p>No usamos cookies propias. En el almacenamiento de tu navegador quedan tu sesión, para no pedirte la contraseña cada vez; el borrador de una reserva, hasta que cierras la pestaña; y lo que respondiste cuando ofrecimos instalar la aplicación o medir las visitas.</p>
      <CambiarDecision />
    </div>,
  ],
  [
    'plazo',
    'Cuánto tiempo los guardamos',
    <div key="t">
      <p>Mientras tengas tu cuenta. Cuando la cierras borramos en ese momento tu nombre, correo, teléfono, fotos, vehículos y favoritos, y retiramos tus estacionamientos.</p>
      <p>Lo que también es de otra persona queda sin tu nombre: las reservas y sus pagos, porque la ley tributaria obliga a conservar los cobros; tus reseñas; y los mensajes que ya enviaste.</p>
    </div>,
  ],
  [
    'derechos',
    'Tus derechos',
    <div key="e">
      <p>La Ley 19.628 te permite saber qué datos tuyos tenemos, corregirlos, borrarlos y bloquear su uso. Casi todo lo haces sin escribirnos:</p>
      <ul>
        <li>En <Link href="/profile">Mi perfil</Link> los corriges.</li>
        <li>En <Link href="/profile?tab=cuenta">Mi perfil, Cuenta</Link>, descargas una copia de todo o cierras tu cuenta.</li>
      </ul>
      <p>Para lo demás, escríbenos a <Correo />. La ley nos da dos días hábiles para responderte; si no lo hacemos, puedes reclamar ante el juzgado civil.</p>
    </div>,
  ],
  ['menores', 'Menores de edad', <p key="m">El sitio es para mayores de 18 años. Si crees que un menor abrió una cuenta, escríbenos y la cerramos.</p>],
  ['cambios', 'Si esto cambia', <p key="c">Publicaremos aquí la versión nueva con su fecha. Si queremos usar tus datos para algo distinto, te lo preguntaremos antes.</p>],
];

export default function Privacidad() {
  return <Documento titulo="Política de privacidad" bajada="Qué datos usamos, para qué, quién los ve y cómo te los llevas o los borras." enCorto={EN_CORTO} secciones={SECCIONES} />;
}
