// OPS-04b, prueba de Tailscale Serve (D-136). Responde con los encabezados que recibe y nada más: sin base, sin datos,
// sin archivos. Escucha solo en 127.0.0.1 y se apaga solo a los 10 minutos.
//
// Uso (en tu PC, no en la del local):
//   node scripts/ops/eco-encabezados.mjs            → escucha en 127.0.0.1:3999
//   tailscale serve --bg 3999                        → publica dentro de tu tailnet
//   (abrí https://<tu-pc>.<tu-tailnet>.ts.net desde el celular, y curl -I desde otra PC)
//   tailscale serve reset                            → saca la publicación
import { createServer } from 'node:http';

const port = Number(process.env.ECO_PORT ?? 3999);
const minutes = 10;

const server = createServer((request, response) => {
  const body = {
    nota: 'Prueba de Tailscale Serve (OPS-04b). Al compartir el resultado, tapá las IPs completas.',
    conexionDesde: request.socket.remoteAddress,
    metodo: request.method,
    encabezados: request.headers,
  };
  response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(request.method === 'HEAD' ? undefined : JSON.stringify(body, null, 2));
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Eco escuchando en http://127.0.0.1:${port} (se apaga solo en ${minutes} minutos; Ctrl+C para cortar antes).`);
});
setTimeout(() => { console.log('Eco apagado.'); server.close(); process.exit(0); }, minutes * 60_000).unref();
