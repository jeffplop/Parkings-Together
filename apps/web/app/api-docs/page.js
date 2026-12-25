import SwaggerWrapper from './SwaggerWrapper'

export const metadata = {
  title: 'API del sitio',
  description: 'Rutas que usa el sitio, con sus datos y respuestas.',
  robots: { index: false },
}

export default function ApiDocsPage() {
  return <SwaggerWrapper />
}
