import { self } from '$app/service-worker';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/')
  )
    return;

  event.respondWith(fetch(request).catch(offline));
});

function offline(): Response {
  return new Response(
    `<!doctype html>
<html lang="es-MX">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Sin conexión | Nexo Clientes</title>
    <style>
      body {
        min-height: 100dvh;
        display: grid;
        place-items: center;
        box-sizing: border-box;
        margin: 0;
        padding: 1rem;
        background: #fff;
        color: #0e1a33;
        font: 1rem/1.5 Candara, 'Segoe UI', system-ui, sans-serif;
      }
      main { max-width: 28rem; text-align: center; }
      h1 { font-size: 1.5rem; }
      a {
        display: inline-flex;
        align-items: center;
        min-height: 3rem;
        padding-inline: 1rem;
        border-radius: .625rem;
        background: #1d4ed8;
        color: #fff;
        font-weight: 700;
      }
      a:focus-visible { outline: 2px solid #2563eb; outline-offset: 3px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Sin conexión</h1>
      <p>Nexo Clientes necesita conexión para acceder a tu sesión y consultar tus clientes.</p>
      <a href="">Reintentar conexión</a>
    </main>
  </body>
</html>`,
    {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
      },
    },
  );
}
