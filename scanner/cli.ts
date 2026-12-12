import { roots, scan } from './scan.ts';
import { Vault } from '../mcp-server/vault.ts';
const args = process.argv.slice(2);
if (!args[0] || ![1, 3].includes(args.length) || (args.length === 3 && args[1] !== '--author')) {
  console.error('Usage: npm run scan -- <repo-or-parent> [--author <local-email>]');
  process.exit(2);
}
const vault = new Vault();
try {
  const dirs = roots(args[0]);
  if (!dirs.length) throw Error();
  for (const dir of dirs) {
    try {
      const card = vault.importScan(dir, scan(dir, args[2]));
      console.log(JSON.stringify(card));
    } catch {
      console.error('Skipped a repository: cannot read committed history or tree.');
      process.exitCode = 1;
    }
  }
} catch {
  console.error('No readable local Git roots found.');
  process.exitCode = 1;
} finally {
  vault.close();
}
