import { telemetry } from './telemetry-node.ts';
import process from 'node:process';
import { configureAdapter } from './node-configuration.ts';
import type { Duplex } from 'node:stream';
import { Server, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { apiProblem } from './src/lib/shared/api-error.ts';

const config = configureAdapter();
const entry = './build/index.js';
const adapter: unknown = await import(entry);
if (
  !adapter ||
  typeof adapter !== 'object' ||
  !('server' in adapter) ||
  !(adapter.server instanceof Server)
) {
  throw new Error('El adaptador compilado no exporta un servidor HTTP.');
}
const { server } = adapter;
const relay = new WebSocketServer({ noServer: true, maxPayload: 1024 });
const origin = config.origin;
const errorPage = readFileSync(new URL('./src/error.html', import.meta.url));
const listeners = server.listeners('request');
const [handleRequest] = listeners;
if (!handleRequest || listeners.length !== 1) {
  throw new Error('No se pudo conectar el manejador HTTP del portal.');
}
server.removeAllListeners('request');
server.on('request', (request: IncomingMessage, response: ServerResponse) => {
  const contentType = request.headers['content-type']
    ?.split(';')[0]
    ?.trim()
    .toLowerCase();
  const form =
    contentType === 'application/x-www-form-urlencoded' ||
    contentType === 'multipart/form-data' ||
    contentType === 'text/plain';
  const path = request.url?.split('?')[0];
  const crossOriginWrite =
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method ?? '') &&
    request.headers.origin !== origin;
  if (
    crossOriginWrite &&
    (path === '/api' || path?.startsWith('/api/')) &&
    (!contentType ||
      form ||
      contentType === 'text/ping' ||
      contentType === 'application/x-sveltekit-formdata')
  ) {
    const error = apiProblem(
      403,
      'El origen de la solicitud no está permitido.',
      {
        oauth: path === '/api/auth/token' || path === '/api/auth/token/',
      },
    );
    response.writeHead(error.status, {
      ...Object.fromEntries(error.headers),
      'Cache-Control': 'no-store',
    });
    void error.text().then((body) => response.end(body));
    return;
  }
  if (
    request.method === 'POST' &&
    request.headers.accept?.includes('text/html') &&
    !request.url?.startsWith('/api/') &&
    form &&
    crossOriginWrite
  ) {
    response.writeHead(403, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(errorPage);
    return;
  }
  Reflect.apply(handleRequest, server, [request, response]);
});
const backend = new URL('/internal/customers/events', config.apiUrl);
backend.protocol = backend.protocol === 'https:' ? 'wss:' : 'ws:';
let connections = 0;

function reject(socket: Duplex, status: string): void {
  if (!socket.destroyed)
    socket.end(
      `HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    );
}

function upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
  socket.on('error', () => socket.destroy());
  if (request.url !== '/api/customers/events')
    return reject(socket, '404 Not Found');
  if (request.headers.origin !== origin) return reject(socket, '403 Forbidden');
  const token = request.headers.cookie?.match(
    /(?:^|;\s*)customer_session=([\w.-]+)(?:;|$)/,
  )?.[1];
  if (!token) return reject(socket, '401 Unauthorized');
  if (connections >= 128) return reject(socket, '503 Service Unavailable');

  connections += 1;
  const upstream = new WebSocket(backend, {
    headers: { Authorization: `Bearer ${token}` },
    handshakeTimeout: 4000,
    maxPayload: 1024,
    perMessageDeflate: false,
  });
  socket.once('close', () => {
    connections -= 1;
    upstream.terminate();
  });

  upstream.on('unexpected-response', (_request, response) => {
    response.resume();
    reject(
      socket,
      response.statusCode === 403 ? '403 Forbidden' : '503 Service Unavailable',
    );
  });
  upstream.on('error', () => {
    if (upstream.readyState !== WebSocket.OPEN) socket.destroy();
  });
  upstream.once('open', () => {
    if (socket.destroyed) return upstream.terminate();
    relay.handleUpgrade(request, socket, head, (client) => {
      upstream.on('message', (data, binary) => {
        if (client.readyState !== WebSocket.OPEN) return;
        if (client.bufferedAmount > 16384) return client.terminate();
        client.send(data, { binary });
      });
      upstream.once('close', (code) => {
        if (client.readyState === WebSocket.OPEN)
          client.close(code === 1008 ? 1008 : 1013);
      });
      client.on('error', () => client.terminate());
      client.on('message', () => client.close(1008));
    });
  });
}

server.on('upgrade', upgrade);

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    for (const client of relay.clients) client.terminate();
  });
}

process.on('sveltekit:shutdown', () => {
  void telemetry?.shutdown().catch(() => {});
});
