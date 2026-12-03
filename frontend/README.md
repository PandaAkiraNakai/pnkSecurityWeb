# PNKSecurity · Frontend (React + TypeScript)

Carta digital de restaurantes con inicio de sesión, comentarios y pedidos, construida con Vite.

| Página | Qué muestra |
| --- | --- |
| `/` | Restaurantes en tarjetas (foto, dirección y cuántos platos tiene la carta) |
| `/restaurante/N` | Carta y comentarios; con sesión, botón «Agregar» en cada plato y el panel «Tu pedido» para enviarlo al garzón |
| `/cuenta` | Con sesión: tus datos, tus pedidos (enviados y sin enviar) y tus comentarios |
| `/?id=N` | Los QR antiguos: la barra cambia a `/restaurante/N` sin recargar |
| Otra ruta | Página «No encontrado» con enlace a la principal |

Las rutas las resuelve un router propio y pequeño (`src/router.ts`, `src/rutas.ts` y
`components/Enlace.tsx`, con `history.pushState` y `popstate`), sin dependencias nuevas. El servidor
web debe responder `index.html` para cualquier ruta que no sea un archivo (en Nginx:
`try_files $uri /index.html;`), así `/restaurante/N` y `/cuenta` funcionan al recargar.

```bash
npm ci          # instala exactamente lo de package-lock.json
npm run dev     # http://localhost:5173 (el proxy envía /api a http://localhost:3000)
npm test        # pruebas con Vitest (tests/)
npm run build   # genera dist/, lo que publica Jenkins en Nginx
```

- La sesión viaja en una cookie HttpOnly que fija la API: React no lee ni guarda tokens.
- Los cambios (POST, PUT, DELETE) se envían siempre como JSON.
- `src/validacion.ts` valida en el navegador solo para orientar al usuario; la API valida igual.
- El pedido no guarda precios en el navegador: solo envía plato y cantidad, y muestra los subtotales y el total que calcula la API con los precios de la carta. Las rutas de pedidos no llevan id de pedido: la API usa siempre el de la sesión.
- No hay secretos en el frontend: todo lo que se construye llega al navegador.
