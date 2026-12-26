import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';

/** TCP-посредник перед PostgreSQL: позволяет по-настоящему оборвать связь или заставить базу молчать. */
export async function createFlakyProxy(targetUrl: string) {
  const target = new URL(targetUrl);
  const sockets = new Set<Socket>();
  let silent = false;
  let server: Server;
  let port = 0;

  const listen = () =>
    new Promise<void>((resolve) => {
      server = createServer((client) => {
        const upstream = connect(Number(target.port || 5432), target.hostname);
        for (const s of [client, upstream]) {
          sockets.add(s);
          s.on('error', () => {});
          s.on('close', () => {
            sockets.delete(s);
            client.destroy();
            upstream.destroy();
          });
        }
        client.on('data', (chunk) => void (silent || upstream.write(chunk)));
        upstream.on('data', (chunk) => void (silent || client.write(chunk)));
      });
      server.listen(port, '127.0.0.1', () => {
        port = (server.address() as AddressInfo).port;
        resolve();
      });
    });
  const down = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve());
      for (const s of sockets) s.destroy();
    });

  await listen();
  const url = new URL(targetUrl);
  url.host = `127.0.0.1:${port}`;
  return { url: url.href, down, up: listen, setSilent: (value: boolean) => void (silent = value) };
}
