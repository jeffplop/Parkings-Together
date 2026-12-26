import Link from 'next/link';
import Documento, { Correo, Responsable } from '../../src/components/legal/Documento';
import { COMISION_ANFITRION, diasDeAnticipacion } from '../../src/lib/planes';
import { DIAS_MAXIMOS, MAX_SIN_CONFIRMAR, MINUTOS_DE_GRACIA, MINUTOS_PARA_PAGAR, POLITICA_CANCELACION } from '../../src/lib/reservas';
import { NOMBRE, PAGO_AL_ANFITRION } from '../../src/lib/sitio';

export const metadata = {
  title: 'Términos de uso',
  description: `Las reglas para reservar y arrendar estacionamientos en ${NOMBRE}: pagos, cancelaciones, comisiones y responsabilidades.`,
  alternates: { canonical: '/terminos' },
};

const COMISIONES = `${COMISION_ANFITRION.free} %, ${COMISION_ANFITRION.plus} % o ${COMISION_ANFITRION.premium} %`;

const EN_CORTO = [
  'Conectamos a quien busca estacionamiento con quien tiene uno. El estacionamiento es del anfitrión, no nuestro.',
  'El conductor paga el precio publicado, sin cargos extra.',
  POLITICA_CANCELACION,
  `Al anfitrión le descontamos el ${COMISIONES} de cada pago con tarjeta, según su plan.`,
  'Nada de esto limita tus derechos como consumidor.',
];

const SECCIONES = [
  [
    'plataforma',
    'Qué hacemos nosotros',
    <div key="p">
      <Responsable />
      <p>Mostramos los estacionamientos, registramos las reservas, cobramos los pagos con tarjeta y hacemos las devoluciones. No somos dueños de los estacionamientos ni cuidamos los vehículos: eso le corresponde a cada anfitrión.</p>
    </div>,
  ],
  [
    'cuenta',
    'Tu cuenta',
    <ul key="c">
      <li>Tienes que ser mayor de 18 años y usar tu nombre real.</li>
      <li>La misma cuenta sirve para reservar y para publicar.</li>
      <li>Lo que se haga con tu cuenta es tu responsabilidad. Si crees que alguien entró, cambia la contraseña y avísanos.</li>
      <li>Puedes cerrarla cuando no tengas reservas vigentes, desde <Link href="/profile?tab=cuenta">Mi perfil</Link>.</li>
    </ul>,
  ],
  [
    'reservar',
    'Si reservas',
    <ul key="r">
      <li>La reserva queda confirmada cuando pagas con tarjeta, o cuando el anfitrión acepta que le pagues en efectivo.</li>
      <li>Si no eliges cómo pagar en {MINUTOS_PARA_PAGAR} minutos, la plaza se libera.</li>
      <li>Reservas con hasta {diasDeAnticipacion('free')} días de anticipación, o {diasDeAnticipacion('pro')} con el plan Conductor Pro, y por un máximo de {DIAS_MAXIMOS} días. Puedes tener {MAX_SIN_CONFIRMAR} reservas por confirmar a la vez.</li>
      <li>Usa la plaza que reservaste, sal a la hora y respeta las normas del lugar. Si te vas a atrasar, avísale al anfitrión: otra persona puede venir después.</li>
      <li>Respondes por tu vehículo y por los daños que causes.</li>
    </ul>,
  ],
  [
    'publicar',
    'Si publicas',
    <ul key="a">
      <li>El estacionamiento tiene que ser tuyo, o debes tener permiso para arrendarlo. Si está en un edificio o condominio, revisa antes su reglamento.</li>
      <li>Las fotos, el precio, el tamaño y la ubicación tienen que ser reales.</li>
      <li>Una reserva confirmada es un compromiso: ten la plaza libre a la hora acordada. Si cancelas, el conductor recupera todo.</li>
      <li>Lo que ganas puede pagar impuestos, y declararlo te corresponde a ti.</li>
    </ul>,
  ],
  [
    'pagos',
    'Precios y pagos',
    <div key="g">
      <p>Cada anfitrión pone su precio. El conductor ve el total antes de confirmar y paga con tarjeta, en la página de Transbank, o en efectivo al llegar. Si reservas una fracción de hora, pagas solo esa fracción.</p>
      <p>Del pago con tarjeta descontamos la comisión del plan del anfitrión: {COMISIONES}. Del efectivo no descontamos nada. {PAGO_AL_ANFITRION}</p>
      {process.env.NEXT_PUBLIC_WEBPAY_PRUEBA && <p>Hoy los pagos con tarjeta funcionan en modo de prueba: no se cobra ni se transfiere dinero real.</p>}
      <p>Si te piden pagar por fuera del sitio, no lo hagas: no podríamos devolverte el dinero.</p>
    </div>,
  ],
  [
    'cancelaciones',
    'Cancelaciones y devoluciones',
    <div key="d">
      <p>{POLITICA_CANCELACION} Después de esos {MINUTOS_DE_GRACIA} minutos puedes cancelar, pero no se devuelve el pago.</p>
      <p>La devolución se hace a la misma tarjeta, y tu banco define cuántos días tarda en aparecer. Si ibas a pagar en efectivo no hay nada que devolver.</p>
      <p>Si llegas y no puedes estacionar por un problema del lugar, avísale al anfitrión por el chat y escríbenos a <Correo />.</p>
    </div>,
  ],
  [
    'resenas',
    'Reseñas y mensajes',
    <div key="s">
      <p>Opina solo quien terminó una reserva en ese lugar, una vez por reserva. Cuenta lo que pasó de verdad y sin insultos.</p>
      <p>No borramos una reseña porque sea mala. Retiramos las falsas, las ofensivas y las que muestran datos de otras personas. Lo mismo vale para las fotos y los mensajes.</p>
    </div>,
  ],
  [
    'prohibido',
    'Lo que no se puede hacer',
    <ul key="n">
      <li>Publicar lugares que no existen o que no puedes arrendar.</li>
      <li>Hacerse pasar por otra persona o por {NOMBRE}.</li>
      <li>Guardar en el estacionamiento algo distinto de tu vehículo, o usarlo para algo ilegal.</li>
      <li>Usar los datos de otra persona para algo que no sea la reserva.</li>
      <li>Atacar el sitio o copiar su contenido de forma automática.</li>
    </ul>,
  ],
  [
    'responsabilidad',
    'Quién responde por qué',
    <div key="q">
      <p>El anfitrión responde por el estado, la seguridad y la disponibilidad de su estacionamiento. El conductor, por su vehículo y por cómo usa el lugar. Nosotros, por registrar bien la reserva, cobrar lo que se mostró y devolver lo que corresponde.</p>
      <p>No ofrecemos un seguro. Antes de dejar o recibir un vehículo, revisa qué cubre el tuyo.</p>
      <p>Nada en esta página reduce los derechos que te da la Ley 19.496 de protección al consumidor, incluidos los que se refieren a los estacionamientos.</p>
    </div>,
  ],
  [
    'suspension',
    'Suspensión de cuentas',
    <p key="u">Podemos suspender una cuenta que incumpla estas reglas o ponga en riesgo a otros. Te diremos el motivo, y puedes pedirnos que lo revisemos.</p>,
  ],
  [
    'cambios',
    'Cambios, ley y reclamos',
    <div key="l">
      <p>Si estas reglas cambian, publicaremos aquí la versión nueva con su fecha. Una reserva se rige por las que estaban vigentes cuando la hiciste.</p>
      <p>Se aplica la ley chilena. Si tienes un problema, escríbenos primero a <Correo />. También puedes reclamar en el Sernac o en el juzgado de policía local de tu comuna.</p>
    </div>,
  ],
];

export default function Terminos() {
  return <Documento titulo="Términos de uso" bajada="Las reglas para reservar y para arrendar tu estacionamiento. Al crear una cuenta las aceptas." enCorto={EN_CORTO} secciones={SECCIONES} />;
}
