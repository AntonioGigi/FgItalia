/**
 * Anteprima del sito sul proprio computer: lo costruisce, lo avvia con le funzioni vere e apre il browser.
 * Uso: npm run anteprima [-- /pagina/da/aprire/]     (per chiuderla: Ctrl+C)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const PORTA = 4400;
const indirizzo = `http://localhost:${PORTA}${process.argv[2] ?? '/'}`;
const opzioni = { stdio: 'inherit', shell: process.platform === 'win32' };

// valori di prova casuali, solo per questo computer (il file è escluso da git)
if (!existsSync('.dev.vars')) {
  const casuale = () => randomBytes(18).toString('hex');
  writeFileSync('.dev.vars', `ADMIN_PASSWORD=${casuale()}\nSESSION_SECRET=${casuale()}\nURL=http://localhost:${PORTA}\n`);
}

if (spawnSync('npx', ['astro', 'build'], opzioni).status !== 0) process.exit(1);

const server = spawn('npx', ['wrangler', 'dev', '--port', String(PORTA)], opzioni);
let chiuso = false;
server.on('exit', (codice) => {
  chiuso = true;
  process.exitCode = codice ?? 0;
});

for (let i = 0; i < 60 && !chiuso; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  const pronto = await fetch(indirizzo).then((r) => r.ok, () => false);
  if (!pronto || chiuso) continue;
  console.log(`\nSito pronto: ${indirizzo}\n`);
  const [comando, argomenti] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', indirizzo]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [indirizzo]];
  spawn(comando, argomenti, { stdio: 'ignore' }).on('error', () => console.log('Apri tu l’indirizzo qui sopra nel browser.'));
  break;
}
