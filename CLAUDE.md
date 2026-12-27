# FGItalia.it – regole di lavoro

- Rispondi in italiano.
- **Prima di pubblicare, fai vedere il sito al proprietario.** Dopo ogni gruppo di modifiche:
  - se la sessione gira sul suo computer, avvia `npm run anteprima` in background: costruisce il sito e apre da solo
    la finestra del browser. Apri la pagina modificata (`npm run anteprima -- corsi`, per il pannello `-- gestione-ordini`) e lascialo acceso finché guarda. Prima
    allinea il ramo di lavoro con `git pull`. Nel pannello in anteprima la password è `anteprima`, non quella vera;
  - se la sessione gira nel cloud, il suo browser non può raggiungere il sito avviato: manda le schermate.
- Pubblica (unione in `main`, che fa partire Netlify) solo quando scrive "pubblica".
- Mai chiedere o scrivere in chat password e chiavi: vanno solo nelle variabili di Netlify/Cloudflare.
- Prima di ogni invio: `npx vitest run`, `npx astro check`, `npx astro build`.
- Segui la scheda di stile in `DESIGN.md`.
- Usa sempre lo stile di FGItalia, anche quando si prende spunto da altri siti: blu notte `#0f2138`, oro `#e0a030` per le azioni
  principali, Plus Jakarta Sans, pulsanti arrotondati. Colori del sito in `src/styles/global.css`, del pannello in `src/styles/pannello.css`.
