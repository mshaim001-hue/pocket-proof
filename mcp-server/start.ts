import { app } from './http.ts';
import { Vault } from './vault.ts';

const server = app(new Vault());
server.listen(Number(process.env.PORT ?? 4317), '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string')
    console.log('Pocket Proof → http://127.0.0.1:' + address.port);
});
