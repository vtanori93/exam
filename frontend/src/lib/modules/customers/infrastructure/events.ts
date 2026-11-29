export function watchCustomerChanges(refresh: () => void) {
  const address = new URL('/api/customers/events', window.location.href);
  address.protocol = address.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket: WebSocket;
  let reconnect: ReturnType<typeof setTimeout>;
  let active = true;
  let delay = 1000;

  function connect() {
    socket = new WebSocket(address);
    socket.addEventListener('message', ({ data }) => {
      if (active && data === 'customers.changed') {
        delay = 1000;
        refresh();
      }
    });
    socket.addEventListener('close', ({ code }) => {
      if (!active || code === 1008) return;
      reconnect = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30000);
    });
  }

  connect();
  const reconcile = setInterval(refresh, 30000);
  return () => {
    active = false;
    clearTimeout(reconnect);
    clearInterval(reconcile);
    socket.close();
  };
}
