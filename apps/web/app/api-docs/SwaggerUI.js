'use client'
import { useEffect, useRef } from 'react'
import SwaggerUIBundle from 'swagger-ui-dist/swagger-ui-es-bundle'
import 'swagger-ui-dist/swagger-ui.css'

export default function SwaggerUIComponent() {
  const caja = useRef(null)
  useEffect(() => {
    const { classList } = document.documentElement
    classList.add('dark-mode') // así activa Swagger su tema oscuro
    const nodo = caja.current.appendChild(document.createElement('div'))
    SwaggerUIBundle({
      domNode: nodo,
      url: '/openapi.yaml',
      docExpansion: 'list',
      defaultModelsExpandDepth: 0,
      supportedSubmitMethods: ['get'], // el botón actúa sobre los datos reales: solo lecturas
    })
    return () => {
      nodo.remove()
      classList.remove('dark-mode')
    }
  }, [])
  return <div ref={caja} />
}
