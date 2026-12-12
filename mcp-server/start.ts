import { app } from './http.ts';
import { DemoSessions } from './demo.ts';
import { Vault } from './vault.ts';
const demo = process.env.PUBLIC_DEMO === '1';
const host = demo ? '0.0.0.0' : '127.0.0.1';
const server = app(demo ? new DemoSessions() : new Vault());
server.listen(Number(process.env.PORT ?? 4317), host, () => {
  const address = server.address();
  if (address && typeof address !== 'string')
    console.log(
      demo
        ? 'Pocket Proof · synthetic public demo on port ' + address.port
        : 'Pocket Proof → http://127.0.0.1:' + address.port,
    );
});
