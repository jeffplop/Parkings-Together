import { Inter, Outfit } from 'next/font/google';
import { Toaster } from 'react-hot-toast';
import Analytics from '../src/components/Analytics';
import Navbar from '../src/components/Navbar';
import PWAInstallPrompt from '../src/components/PWAInstallPrompt';
import Pie from '../src/components/marco/Pie';
import { NOMBRE, SITIO } from '../src/lib/sitio';
import '../src/iconos/iconos.css';
import './globals.css';

// Next descarga las tipografías al compilar y las sirve desde este mismo sitio.
const texto = Inter({ subsets: ['latin'], variable: '--fuente-texto' });
const titulos = Outfit({ subsets: ['latin'], variable: '--fuente-titulos' });

const DESCRIPCION = 'Encuentra y reserva estacionamiento por hora cerca de donde vas, o arrienda el tuyo cuando no lo usas. En Chile, entre particulares.';

export const metadata = {
  metadataBase: new URL(SITIO),
  title: { default: `${NOMBRE}: estacionamientos por hora entre particulares`, template: `%s | ${NOMBRE}` },
  description: DESCRIPCION,
  applicationName: NOMBRE,
  openGraph: { type: 'website', locale: 'es_CL', siteName: NOMBRE },
  twitter: { card: 'summary_large_image' },
};

export const viewport = { themeColor: '#020617', colorScheme: 'dark' };

const AVISOS = {
  style: { background: '#1e293b', color: '#f8fafc', border: '1px solid rgba(148, 163, 184, 0.28)', borderRadius: '12px' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="es-CL" className={`${texto.variable} ${titulos.variable}`}>
      <body>
        <Navbar />
        <main id="contenido" tabIndex={-1}>{children}</main>
        <Pie />
        <Toaster position="top-right" containerStyle={{ top: 76 }} toastOptions={AVISOS} />
        <PWAInstallPrompt />
        <Analytics />
      </body>
    </html>
  );
}
