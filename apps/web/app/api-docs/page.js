import SwaggerWrapper from './SwaggerWrapper'

export const metadata = {
  title: 'API REST',
  description: 'Documentación interactiva de la API de Parkings Together',
}

export default function ApiDocsPage() {
  return (
    <div style={{ minHeight: '100vh', background: '#fff' }}>
      <SwaggerWrapper />
    </div>
  )
}
