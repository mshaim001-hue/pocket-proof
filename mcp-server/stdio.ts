import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Vault } from './vault.ts';
import { makeServer, auditInvalidCall } from './tools.ts';
const vault = new Vault();
const token = process.env.POCKET_TOKEN ?? (process.argv.includes('--owner') ? vault.owner : '');
const principal = vault.identify(token);
if (!principal) {
  console.error('Supply POCKET_TOKEN or start locally with --owner.');
  process.exit(1);
}
const transport = new StdioServerTransport();
await makeServer(vault, token).connect(transport);
const dispatch = transport.onmessage!;
transport.onmessage = (message) => {
  auditInvalidCall(vault, principal.label, message);
  dispatch(message);
};
