# ADR 0003 — Content-Security-Policy: huellas en páginas estáticas, nonce en las dinámicas

- **Estado:** Aceptada
- **Fecha:** 2026-12-23
- **Relacionada con:** [ADR 0001](0001-proteccion-de-rutas-sin-middleware.md)

---

## Contexto

La sesión de Supabase vive en `localStorage`, así que cualquier script inyectado en la
página podría robarla. Una CSP que impida ejecutar código en línea ajeno es la defensa que
corresponde a ese riesgo.

La primera versión ponía un **nonce por petición** desde `middleware.js`, y habría dejado el
sitio **en blanco en producción**. Casi todas las páginas se generan al compilar: su HTML ya
está escrito y no puede llevar un nonce que cambia en cada visita. Al medirlo en Chrome, la
portada tenía 0 de 26 scripts con nonce y 24 bloqueos. Ni las pruebas unitarias, ni el
build, ni el CI lo detectaban, porque ninguno abre un navegador.

## Decisión

Una política base para todo el sitio, endurecida según cómo se genera cada página. Los
orígenes permitidos se definen en un solo archivo: `apps/web/src/lib/csp.mjs`.

| Variante | Dónde se aplica | Scripts en línea permitidos |
|---|---|---|
| **Base** | Cabecera en `next.config.mjs`, todo el sitio | Todos (red de seguridad; limita además conexiones, formularios y marcos) |
| **Huellas** | `<meta>` que `scripts/adaptador-csp.mjs` agrega a cada página estática al compilar | Solo los que generó el build, identificados por su SHA-256 |
| **Nonce** | Cabecera en `middleware.js`, para `/estacionamiento/[id]` | Solo los que llevan el nonce de esa visita |

Cuando una página recibe dos políticas, el navegador exige cumplir ambas: la más estricta manda.

Las huellas se agregan desde un [adaptador de Next](https://nextjs.org/docs/app/api-reference/config/next-config-js/adapterPath),
que corre dentro de `next build`. Vercel copia ahí mismo las páginas con el suyo, así que un paso
posterior al build llega tarde: el nuestro va primero y después llama al de Vercel.

Con esto `middleware.js` vuelve a existir, pero **no protege rutas ni autoriza a nadie**; lo
decidido en el ADR 0001 sigue vigente. Next 16 prefiere que ese archivo se llame `proxy.js` y lo
recuerda en cada build; el nombre anterior sigue funcionando.

## Consecuencias

**Positivas**

- Un `<script>` en línea o un atributo `onerror` inyectado no se ejecuta en ninguna página.
- Las páginas siguen siendo estáticas y se sirven desde la caché de la CDN.
- `e2e/csp.spec.js` abre **cada página** del build de producción en Chrome y falla si algo se
  bloquea, si React no toma el control o si una inyección llega a ejecutarse.

**Negativas / riesgos asumidos**

- Al agregar un servicio externo hay que declararlo en `csp.mjs`. Si se olvida, el navegador
  lo bloquea y lo avisa en la consola.
- Si una ruta deja de ser estática, hay que sumarla al `matcher` de `middleware.js`. Mientras
  tanto queda con la política base: funciona, pero con menos protección.
- `style-src` conserva `'unsafe-inline'`: styled-jsx y los atributos `style` de React lo
  necesitan. El riesgo es menor, porque un estilo no ejecuta código.
- Depende de los adaptadores de Next. Si cambiaran, las páginas quedarían con la política base.
  Se comprueba buscando la etiqueta en el sitio publicado:
  `curl -s https://<dominio>/ | grep -c 'http-equiv="Content-Security-Policy"'` debe dar `1`.

## Alternativas consideradas

| Alternativa | Por qué se descartó |
|---|---|
| Nonce en todas las páginas | Obliga a generarlas en cada visita. Medido en el sitio publicado, la espera del servidor pasa de unos 80 ms (estática) a unos 220 ms (dinámica), a cambio de nada que las huellas no den. |
| `experimental.sri` de Next | Firma los archivos `.js`, pero no los scripts en línea que Next inserta en cada página. |
| Solo la política base | No detiene un script en línea inyectado, que es justo el riesgo principal. |
