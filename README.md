# FGItalia – sito web e negozio online

Nuovo sito di **FGItalia di Francesco Gieri** (prodotti per la fisioterapia, Acireale), riscritto da zero.

- **Tecnologia:** [Astro](https://astro.build) (sito statico velocissimo) + funzioni server su Cloudflare Workers per il negozio.
- **Pannello contenuti** su `/admin/` ([Decap CMS](https://decapcms.org)): prodotti, prezzi, disponibilità, corsi, novità, categorie, marchi, contatti, spedizione.
- **Negozio:** carrello, pagamento sicuro con [Stripe](https://stripe.com) (carta, PayPal, Apple Pay, Google Pay), oppure ordine su WhatsApp.
- **Ordini:** email a FGItalia per ogni ordine, email di conferma al cliente, pagina `/ordine/` dove il cliente segue lo stato, pannello `/gestione-ordini/` per segnare "in lavorazione", "spedito" (con tracking) e "consegnato": il cliente riceve un'email a ogni passaggio.
- **Area clienti** (`/account/`, riservata ai professionisti): accesso con email e password, storico ordini con fatture in PDF, dati fiscali salvati (P.IVA, SDI, PEC) e già compilati al pagamento, manuali e certificati CE dei prodotti acquistati, riordino rapido dei consumabili, preventivi PDF dal carrello, promemoria di manutenzione delle apparecchiature e richieste di assistenza prioritarie.
- **Avvisi:** iscrizione agli avvisi su corsi e offerte; quando si pubblica un nuovo corso parte da sola un'email a tutti gli iscritti ([Brevo](https://www.brevo.com), piano gratuito).
- **Social e Google:** WhatsApp, Instagram, Facebook, anteprime per la condivisione, dati strutturati, sitemap, feed prodotti per Google Shopping (`/feed-google.xml`).

## Struttura

| Cosa | Dove |
| --- | --- |
| Dati aziendali, contatti e social, negozio, testi della home | `src/data/azienda.json`, `contatti.json`, `negozio.json`, `home.json` |
| Avviso in alto (ferie, spedizioni sospese), Chi siamo, domande frequenti | `src/data/avviso.json`, `chi-siamo.json`, `domande.json` |
| Prodotti (uno per file, con prezzo IVA esclusa) | `src/content/prodotti/*.md` |
| Corsi di formazione | `src/content/corsi/*.md` |
| Categorie / Marchi | `src/content/categorie/*.json`, `src/content/marchi/*.json` |
| Novità e offerte | `src/content/novita/*.md` |
| Foto prodotti, schede tecniche PDF, foto dello showroom | `public/uploads/` |
| Pagine | `src/pages/` |
| Conti del negozio (IVA, spedizione) | `src/lib/negozio.ts` |
| Funzioni server (pagamento, ordini, email, avvisi, area clienti) | `server/funzioni/`, `server/lib/`, `server/worker.ts` |
| Area clienti | `src/pages/account/`, `server/funzioni/account*.mts`, `server/lib/clienti.ts` |
| Test automatici | `tests/` (`npm test`) |
| Configurazione del pannello | `public/admin/config.yml` |

## Sviluppo

```sh
npm install
npm run dev      # http://localhost:4321
npm test         # test automatici di conti, pagamenti e ordini
npm run build    # controlli + test + sito in dist/
```

## Messa online (Cloudflare)

Il sito gira su **Cloudflare Workers** (piano *Workers Paid*, circa 5 $ al mese): pagine e immagini sono serviti direttamente da Cloudflare, gli indirizzi `/api/…` dalle funzioni in `server/funzioni/` (vedi `server/worker.ts` e `wrangler.jsonc`). Ordini, clienti, preventivi, messaggi e fatture sono nell'archivio **R2** `fgitalia-dati`. Le pubblicazioni non hanno crediti da consumare.

La pubblicazione è automatica con **GitHub Actions** (`.github/workflows/pubblica.yml`): a ogni modifica del ramo `main`, compresi i salvataggi del pannello `/admin/`, il sito viene controllato, testato e pubblicato in 2-3 minuti. Ogni notte si ripubblica da solo **solo** se quel giorno una promozione inizia o finisce o un corso diventa "già svolto".

1. **Account Cloudflare:** registrati su [dash.cloudflare.com](https://dash.cloudflare.com), poi *Workers & Pages → Plans* → **Workers Paid**. Attiva anche **R2** (*R2 Object Storage* → attiva; lo spazio incluso basta e avanza).
2. **Chiave per GitHub:** *My Profile → API Tokens → Create Token* → modello **Edit Cloudflare Workers** → *Continue → Create Token*. Copia il token e l'**Account ID** (in *Workers & Pages*, colonna a destra).
3. **Su GitHub**, repository → *Settings → Secrets and variables → Actions → New repository secret*: `CLOUDFLARE_API_TOKEN` (il token) e `CLOUDFLARE_ACCOUNT_ID`. Poi *Actions → Pubblica su Cloudflare → Run workflow*: il sito compare su `https://fgitalia.<tuo-sottodominio>.workers.dev`.
4. **Variabili e segreti:** su Cloudflare, *Workers & Pages → fgitalia → Settings → Variables and Secrets*, aggiungi tutte le voci della tabella più sotto come **Secret**, più `URL` (testo normale) con l'indirizzo del sito, es. `https://www.fgitalia.it`.
5. **Pannello `/admin/` (prodotti e contenuti):** si entra con la **stessa password del pannello ordini** (`ADMIN_PASSWORD`, più il codice della verifica in due passaggi se attiva). Il pannello salva le modifiche nel repository con un token GitHub limitato:
   1. GitHub → foto profilo → *Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*.
   2. Nome "FGItalia pannello", scadenza la più lunga disponibile, *Repository access: Only select repositories* → `FgItalia`.
   3. *Permissions → Repository permissions → Contents: Read and write*. Genera e copia il token.
   4. Su Cloudflare (e su Netlify, finché il sito è lì) aggiungi il segreto `GITHUB_CMS_TOKEN` con il token. Alla scadenza crea un token nuovo e sostituiscilo.
6. **Moduli contatti e corsi:** arrivano nel pannello, scheda *Messaggi*, e per email a `EMAIL_NOTIFICHE` (rispondendo si scrive al cliente). Le **recensioni** (scheda *Recensioni*) le scrive solo chi ha un ordine consegnato, dalla pagina dell’ordine: vanno pubblicate anche quelle negative, si rifiutano solo per i motivi in elenco.
7. **Dominio:** su Cloudflare *Add a domain* → `fgitalia.it` (piano Free): Cloudflare copia i record DNS esistenti. **Controlla che ci siano tutti i record della posta Aruba** (MX, `mail`, `pop3`, `smtp`, `imap`, i TXT di SPF/DMARC e i record di Brevo) prima di cambiare i *name server* presso Aruba con quelli indicati da Cloudflare. Poi in *Workers & Pages → fgitalia → Settings → Domains & Routes → Add → Custom domain* aggiungi `www.fgitalia.it` e `fgitalia.it`. I vecchi indirizzi WordPress sono reindirizzati in `public/_redirects`; le intestazioni di sicurezza sono in `public/_headers`.

**Periodo di passaggio:** finché il dominio punta ancora a Netlify, lo stesso codice gira anche lì (`netlify.toml`): le funzioni di `server/netlify/` richiamano quelle di `server/funzioni/` con l'archivio su Netlify Blobs (`server/lib/archivio-netlify.ts`). Dopo lo spostamento del dominio si possono cancellare `netlify.toml`, `server/netlify/`, `server/lib/archivio-netlify.ts` e il pacchetto `@netlify/blobs`.

Prova in locale con le funzioni vere: `npm run build && npx wrangler dev` (le variabili di prova vanno in un file `.dev.vars`, escluso da git).

Più comodo: `npm run anteprima` costruisce il sito, lo avvia e apre da solo il browser (per una pagina precisa: `npm run anteprima -- corsi`). Nel pannello in anteprima la password è `anteprima`; in `/admin/` si entra senza password e le modifiche sono solo di prova.

## Attivare pagamenti, ordini e avvisi

Tutte le chiavi vanno su Cloudflare, *Workers & Pages → fgitalia → Settings → Variables and Secrets*, come **Secret** (mai nel codice).

### Stripe (pagamenti)
1. Crea l'account su [stripe.com](https://stripe.com) con i dati di FGItalia (P.IVA, IBAN per gli accrediti).
2. *Impostazioni → Metodi di pagamento*: attiva carte, **PayPal**, Apple Pay e Google Pay.
3. *Sviluppatori → Chiavi API*: copia la chiave segreta in `STRIPE_SECRET_KEY`.
4. *Sviluppatori → Webhook → Aggiungi endpoint*: indirizzo `https://www.fgitalia.it/api/stripe-webhook`, eventi `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`. Copia il "segreto di firma" in `STRIPE_WEBHOOK_SECRET`.
5. Consigliato: installa l'app Stripe sul telefono per ricevere una notifica a ogni pagamento.

Per provare senza soldi veri usa prima le chiavi "di test" di Stripe e la carta `4242 4242 4242 4242`.

### Brevo (email)
1. Crea l'account gratuito su [brevo.com](https://www.brevo.com) e verifica l'indirizzo mittente (es. `ordini@fgitalia.it`) e, se possibile, il dominio `fgitalia.it`.
2. *SMTP & API → API keys*: crea una chiave e mettila in `BREVO_API_KEY`.
3. *Contatti → Liste*: crea la lista "Avvisi corsi e offerte" e metti il suo numero (ID) in `BREVO_LISTA_ID`.

### Altre variabili
| Variabile | A cosa serve |
| --- | --- |
| `EMAIL_MITTENTE` | indirizzo verificato su Brevo da cui partono le email |
| `EMAIL_NOTIFICHE` | dove ricevere gli avvisi di ordini, messaggi, preventivi e assistenza; più indirizzi separati da virgola, es. `francescogieri@virgilio.it, commerciale@fgitalia.it` (se vuota: l'email del sito) |
| `ADMIN_PASSWORD` | password del pannello ordini `/gestione-ordini/` e del pannello contenuti `/admin/` (lunga, almeno 12 caratteri) |
| `GITHUB_CMS_TOKEN` | token GitHub "fine-grained" con cui `/admin/` salva prodotti e pagine (vedi "Messa online") |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | facoltative: accesso con Google per i clienti (vedi sotto) |
| `SESSION_SECRET` | chiave segreta per l'area clienti: una frase lunga e casuale (almeno 32 caratteri). Se la cambi, tutti i clienti devono rifare l'accesso |
| `INSTAGRAM_TOKEN` | facoltativo: mostra gli ultimi post Instagram in home |
| `LOGO_EMAIL` | facoltativo: indirizzo del logo nelle email. Di default è il file del logo nel repository pubblico su GitHub, sempre raggiungibile da Brevo (se il repository diventa privato, impostala, es. `https://www.fgitalia.it/uploads/logo-fgitalia.png`) |

### Promozioni
Dal pannello `/admin/` → *Promozioni*: percentuale di sconto, su tutto / alcune categorie / alcuni prodotti, date di inizio e fine. Quando è attiva, i prezzi scontati valgono ovunque (schede, carrello, pagamento Stripe, preventivi, feed Google Shopping), compaiono la striscia rossa in cima al sito, la pagina `/offerte/` e la sezione "In offerta" in home. Con *Avvisa via email gli iscritti* parte una sola email alla lista Brevo.

### Area clienti
Gli account dei clienti, i preventivi e le richieste di assistenza sono salvati nell'archivio R2 su Cloudflare, come gli ordini: non servono altri servizi.

1. Aggiungi la variabile `SESSION_SECRET` (vedi tabella sopra). Per generarla puoi usare un gestore di password o il comando `openssl rand -base64 48`.
2. **Fatture:** dopo aver emesso la fattura elettronica, apri l'ordine in `/gestione-ordini/` e carica la copia PDF. Il cliente la riceve per email e la ritrova nel suo account.
3. **Documenti dei prodotti:** nel pannello `/admin/`, in ogni prodotto, la lista "Manuali, certificati CE e altri documenti" accetta i PDF. I clienti che hanno acquistato il prodotto li vedono nell'area clienti (compaiono anche nella scheda del prodotto).
4. **Riordino rapido:** i prodotti della categoria "Materiali di consumo" compaiono in automatico; per altri prodotti accendi "Materiale di consumo".
5. **Manutenzione:** le apparecchiature hanno un promemoria ogni 12 mesi, modificabile per prodotto con "Manutenzione ogni (mesi)" (0 = nessuna). Ogni mattina il sito manda un'email ai clienti con una scadenza entro 30 giorni.
6. **Assistenza:** le richieste arrivano via email a `EMAIL_NOTIFICHE` (quelle con lo studio fermo hanno 🔴 nell'oggetto) e si gestiscono in `/gestione-ordini/`, scheda "Assistenza". Rispondendo all'email si scrive direttamente al cliente.
7. **Preventivi:** ogni preventivo scaricato da un cliente arriva anche via email a FGItalia, utile per richiamarlo. Nel pannello puoi compilarlo a voce (*Detta il preventivo*, gratis con Chrome, Edge o Safari: controlli e confermi prima che i campi si riempiano). Qualche giorno prima della scadenza parte da solo un promemoria al cliente con il PDF, una volta sola e solo se gliel’hai inviato dal pannello o l’ha scaricato lui, e un riepilogo a FGItalia; si spegne sul singolo preventivo o segnandolo come *accettato*.

8. **Conferma dell'email:** chi si registra può comprare subito e riceve un'email di benvenuto con un link (24 ore) per confermare l'indirizzo. Finché non conferma non vede gli ordini, le fatture e i preventivi collegati a quell'email, così nessuno può registrarsi con l'indirizzo di un altro per leggerli. Con Google o reimpostando la password la conferma è automatica. Gli account mai confermati e mai usati si cancellano da soli dopo 30 giorni.

## Accesso con Google (area clienti)

1. Su [console.cloud.google.com](https://console.cloud.google.com) crea un progetto "FGItalia".
2. *API e servizi → Schermata consenso OAuth*: tipo **Esterno**, nome "FGItalia", email di assistenza, dominio autorizzato `fgitalia.it`, link alla privacy `https://www.fgitalia.it/privacy/`. Lascia gli ambiti di base (email, profilo) e premi **Pubblica app**.
3. *Credenziali → Crea credenziali → ID client OAuth → Applicazione web*. In **URI di reindirizzamento autorizzati** aggiungi `https://www.fgitalia.it/api/account/google/ritorno` (e, per le prove, `https://fgitalia.NOME.workers.dev/api/account/google/ritorno`).
4. Copia **ID client** e **Client secret** su Cloudflare nei segreti `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.
5. Nel pannello `/admin/`, *Impostazioni del sito*, attiva **Accesso con Google nell'area clienti**.

Chi entra con Google per la prima volta completa la registrazione con professione e dichiarazione di operatore del settore. Se l'email coincide con un account esistente, i due si collegano (Google ha già verificato l'email).

## Sicurezza

Cosa fa il sito:
- **HTTPS ovunque** (certificato automatico di Cloudflare, `Strict-Transport-Security`).
- **Content Security Policy** in ogni pagina (`astro.config.mjs`): il browser esegue solo gli script del sito, riconosciuti dalla loro impronta SHA-256. Insieme a `X-Frame-Options`, `Permissions-Policy` e `Cross-Origin-Opener-Policy` (in `public/_headers`) protegge da codice iniettato e da pagine false che incorniciano il sito.
- **Pagamenti:** i dati di carta e PayPal restano su Stripe (PCI DSS); il sito ricalcola i prezzi lato server e accetta solo notifiche di pagamento firmate da Stripe.
- **Verifica in due passaggi (codici TOTP a 6 cifre, app tipo Google Authenticator):** per il pannello ordini (sezione *Sicurezza*) e, facoltativa, per i clienti (*I miei dati*). Segreto cifrato AES-256-GCM, codici usabili una volta sola, 8 codici di recupero salvati solo come impronta, 5 tentativi sbagliati ogni 15 minuti. Vale anche per chi entra con Google. Se si perdono telefono e codici del pannello: su Cloudflare, *R2 → fgitalia-dati*, cancellare `sicurezza/pannello-due-fattori`.
- **Area clienti:** password con scrypt e sale casuale, password troppo comuni rifiutate, sessione in cookie firmato `HttpOnly`/`Secure`/`SameSite`, cambio password che chiude le altre sessioni, richieste accettate solo dal sito stesso.
- **Limiti contro i tentativi a raffica** (`server/lib/limiti.ts`): accesso clienti (8 errori per account, 20 per connessione ogni 15 minuti), pannello ordini (5 errori per connessione ogni 15 minuti, 30 in tutto ogni ora), recupero password (3 email all'ora per indirizzo), registrazioni, ricerca ordini, pagamenti e iscrizioni. I contatori usano impronte: niente IP o email in chiaro.
- **Documenti:** fatture, preventivi e ordini si scaricano solo dal titolare; le pagine con dati personali non vanno in cache né su Google.
- **Errori:** al visitatore solo un codice, il dettaglio resta nei log di Cloudflare (*Workers & Pages → fgitalia → Logs*).

Cosa deve fare chi gestisce il sito:
- Attivare la **verifica in due passaggi (2FA)** su GitHub, Cloudflare, Stripe, Brevo e Aruba: chi entra in uno di questi account vede tutti i dati.
- Usare password lunghe e diverse per `ADMIN_PASSWORD`, `SESSION_SECRET` (almeno 32 caratteri casuali) e gli account dei servizi.
- In GitHub, *Settings → Code security*: attivare **Dependabot security updates** per ricevere le correzioni di sicurezza delle librerie.
- Se una chiave finisce dove non deve (chat, email, foto): rigenerarla subito sul servizio e aggiornarla su Cloudflare.

### Google
- [Google Search Console](https://search.google.com/search-console): aggiungi il sito e invia la sitemap `https://www.fgitalia.it/sitemap.xml`.
- [Google Merchant Center](https://merchants.google.com): aggiungi il feed `https://www.fgitalia.it/feed-google.xml` per comparire gratis in Google Shopping.
- [Google Business Profile](https://www.google.com/business/): scheda dell'azienda su Maps con link al sito.

**Instagram (facoltativo):** imposta `INSTAGRAM_TOKEN` (token della *Instagram API with Instagram Login* di un account Business/Creator) per mostrare gli ultimi post in home. Il token va rinnovato prima della scadenza (60 giorni). Il sito legge i post a ogni pubblicazione.
