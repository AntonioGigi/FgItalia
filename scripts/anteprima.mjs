/**
 * Anteprima del sito sul proprio computer: lo costruisce, lo avvia con le funzioni vere e apre il browser.
 * Uso: npm run anteprima [-- pagina-da-aprire]     (es. gestione-ordini; per chiuderla: Ctrl+C)
 * Nel pannello si entra con la password "anteprima": quella vera vale solo sul sito online.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const PORTA = 4400;
// "corsi", "/corsi/" e la forma in cui Git Bash su Windows trasforma "/corsi/" (C:/Program Files/Git/corsi/)
const pagina = (process.argv[2] ?? '').replace(/^[a-z]:[\\/].*?[\\/]git(?=[\\/])/i, '').replace(/^\/+|\/+$/g, '');
const indirizzo = `http://localhost:${PORTA}/${pagina && `${pagina}/`}`;
const opzioni = { stdio: 'inherit', shell: process.platform === 'win32' };

// valori di prova casuali, solo per questo computer (il file è escluso da git)
if (!existsSync('.dev.vars')) {
  const casuale = () => randomBytes(18).toString('hex');
  writeFileSync('.dev.vars', `ADMIN_PASSWORD=${casuale()}\nSESSION_SECRET=${casuale()}\nURL=http://localhost:${PORTA}\n`);
}

// un'anteprima rimasta aperta mostrerebbe la versione vecchia del sito
if (await fetch(`http://localhost:${PORTA}/`).then(() => true, () => false)) {
  console.error(`C'è già un'anteprima aperta sulla porta ${PORTA}: chiudila (Ctrl+C nella sua finestra) e riprova.`);
  process.exit(1);
}

if (spawnSync('npx', ['astro', 'build'], opzioni).status !== 0) process.exit(1);

// copia dei contenuti per provare /admin/ senza la chiave di GitHub (sta solo in dist/, non va mai online)
const contenuti = {};
for (const cartella of ['src/content', 'src/data'])
  for (const voce of readdirSync(cartella, { recursive: true })) {
    const percorso = `${cartella}/${voce.replaceAll('\\', '/')}`;
    if (/\.(md|json)$/.test(percorso)) contenuti[percorso] = readFileSync(percorso, 'utf8');
  }
writeFileSync('dist/admin/prova.json', JSON.stringify(contenuti));

const server = spawn('npx', ['wrangler', 'dev', '--port', String(PORTA), '--var', 'ADMIN_PASSWORD:anteprima'], opzioni);
let chiuso = false;
server.on('exit', (codice) => {
  chiuso = true;
  process.exitCode = codice ?? 0;
});

for (let i = 0; i < 60 && !chiuso; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  const pronto = await fetch(indirizzo).then((r) => r.ok, () => false);
  if (!pronto || chiuso) continue;
  console.log(`\nSito pronto: ${indirizzo}\nPassword del pannello in anteprima: anteprima\n`);
  const [comando, argomenti] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', indirizzo]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [indirizzo]];
  spawn(comando, argomenti, { stdio: 'ignore' }).on('error', () => console.log('Apri tu l’indirizzo qui sopra nel browser.'));
  break;
}
