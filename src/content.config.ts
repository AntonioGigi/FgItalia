import { defineCollection, reference } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

// Il pannello di gestione può salvare i campi facoltativi vuoti come "" o null:
// li trattiamo come assenti, così un campo lasciato vuoto non blocca la pubblicazione.
const vuotoComeAssente = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());

const categorie = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/categorie' }),
  schema: z.object({
    titolo: z.string(),
    descrizione: z.string(),
    icona: z.enum(['fisioterapia', 'consumabili', 'strumenti', 'palestra', 'monitor', 'diagnostica', 'riabilitazione', 'medicale', 'pilates']),
    /** foto (4:3) mostrata in cima al catalogo e nella home */
    immagine: vuotoComeAssente(z.string()),
    ordine: z.number().default(99),
  }),
});

const marchi = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/marchi' }),
  schema: z.object({
    nome: z.string(),
    logo: vuotoComeAssente(z.string()),
    sito: vuotoComeAssente(z.string()),
  }),
});

const prodotti = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/prodotti' }),
  schema: z.object({
    titolo: z.string(),
    categoria: reference('categorie'),
    sottocategoria: vuotoComeAssente(z.string()),
    marca: vuotoComeAssente(reference('marchi')),
    codice: vuotoComeAssente(z.string()),
    descrizione_breve: z.string(),
    /** Prezzo in euro IVA esclusa; se manca il sito mostra "Prezzo su richiesta" */
    prezzo: z.preprocess((v) => (v === '' || v === null || v === 0 ? undefined : v), z.coerce.number().positive().optional()),
    disponibilita: z.preprocess(
      (v) => v || undefined,
      z.enum(['disponibile', 'su_ordinazione', 'esaurito']).default('disponibile'),
    ),
    /** versioni con prezzo proprio (es. finitura Acero / Rovere): il cliente sceglie quale comprare */
    varianti: z.preprocess(
      (v) => v ?? [],
      z.array(
        z.object({
          nome: z.string().min(1),
          prezzo: z.preprocess((v) => (v === '' || v === null || v === 0 ? undefined : v), z.coerce.number().positive().optional()),
          codice: vuotoComeAssente(z.string()),
        }),
      ),
    ),
    /** come chiamare la scelta fra le varianti nella scheda, es. "Finitura" */
    nome_varianti: z.preprocess((v) => v || undefined, z.string().default('Versione')),
    immagini: z.preprocess((v) => v ?? [], z.array(z.string())),
    specifiche: z.preprocess((v) => v ?? [], z.array(z.object({ nome: z.string(), valore: z.coerce.string() }))),
    scheda_pdf: vuotoComeAssente(z.string()),
    /** manuali, certificati CE e altri documenti: compaiono nella scheda e nell'area clienti di chi l'ha acquistato */
    documenti: z.preprocess(
      (v) => v ?? [],
      z.array(
        z.object({
          titolo: z.string(),
          file: z.string(),
          tipo: z.preprocess((v) => v || undefined, z.enum(['manuale', 'certificato_ce', 'dichiarazione', 'scheda', 'altro']).default('altro')),
        }),
      ),
    ),
    /** prodotto che si riordina spesso (creme, elettrodi, tape…); se manca vale per la categoria "materiali di consumo" */
    consumabile: z.preprocess((v) => (v === null || v === '' ? undefined : v), z.boolean().optional()),
    /** ogni quanti mesi va fatta la manutenzione o la verifica di sicurezza; se manca vale 12 per le apparecchiature */
    manutenzione_mesi: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(0).max(120).optional()),
    /** consumabili e accessori da proporre insieme al prodotto (se vuoto, scelti in automatico) */
    consigliati: z.preprocess((v) => v ?? [], z.array(reference('prodotti'))),
    /** simulatore interattivo dello schermo nella scheda prodotto */
    simulatore: z.preprocess((v) => v || undefined, z.enum(['back4']).optional()),
    /** tre frasi semplici in cima alla scheda; senza, la scheda resta quella normale */
    in_breve: z.preprocess(
      (v) => (v && Object.values(v).some(Boolean) ? v : undefined),
      z.object({ serve_a: z.string(), per_chi: z.string(), non_per: z.string() }).optional(),
    ),
    /** pensato per la casa del paziente: "Aiutami a scegliere" non lo propone per primo a uno studio */
    uso_domiciliare: z.preprocess((v) => v ?? undefined, z.boolean().default(false)),
    in_evidenza: z.boolean().default(false),
    pubblicato: z.boolean().default(true),
  }).transform((d) => {
    // con le varianti il prezzo "da" mostrato nelle schede è il più basso fra le varianti
    const prezzi = d.varianti.map((v) => v.prezzo).filter((p): p is number => !!p);
    return prezzi.length ? { ...d, prezzo: Math.min(...prezzi) } : d;
  }),
});

const novita = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/novita' }),
  schema: z.object({
    titolo: z.string(),
    data: z.coerce.date(),
    immagine: vuotoComeAssente(z.string()),
    riassunto: z.string(),
    pubblicato: z.boolean().default(true),
  }),
});

/** Articoli su un tema trattato con apparecchiature ed esercizi, collegati ai prodotti del catalogo */
const approfondimenti = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/approfondimenti' }),
  schema: z.object({
    titolo: z.string(),
    data: z.coerce.date(),
    argomento: vuotoComeAssente(z.string()),
    immagine: vuotoComeAssente(z.string()),
    credito_foto: vuotoComeAssente(z.string()),
    riassunto: z.string(),
    autore: vuotoComeAssente(z.string()),
    prodotti: z.preprocess((v) => v ?? [], z.array(reference('prodotti'))),
    fonti: z.preprocess((v) => v ?? [], z.array(z.object({ titolo: z.string(), link: vuotoComeAssente(z.url({ protocol: /^https?$/ })) }))),
    pubblicato: z.boolean().default(true),
  }),
});
const corsi = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/corsi' }),
  schema: z.object({
    titolo: z.string(),
    data: z.coerce.date(),
    orario: vuotoComeAssente(z.string()),
    luogo: vuotoComeAssente(z.string()),
    docente: vuotoComeAssente(z.string()),
    prezzo: z.preprocess((v) => (v === '' || v === null || v === 0 ? undefined : v), z.coerce.number().positive().optional()),
    immagine: vuotoComeAssente(z.string()),
    riassunto: z.string(),
    /** alla pubblicazione invia un'email agli iscritti agli avvisi */
    avvisa_iscritti: z.boolean().default(true),
    pubblicato: z.boolean().default(true),
  }),
});

/**
 * Promozioni: sconto in percentuale su tutti i prodotti, su alcune categorie o su
 * singoli prodotti, dal giorno "dal" al giorno "al" compresi. Il prezzo scontato vale
 * ovunque (catalogo, carrello, pagamento, preventivi) perché passa da src/lib/promozioni.ts.
 */
const promozioni = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/promozioni' }),
  schema: z.object({
    titolo: z.string(),
    sconto: z.coerce.number().min(1).max(90),
    applica_a: z.enum(['tutti', 'categorie', 'prodotti']).default('tutti'),
    categorie: z.preprocess((v) => v ?? [], z.array(reference('categorie'))),
    prodotti: z.preprocess((v) => v ?? [], z.array(reference('prodotti'))),
    dal: z.coerce.date(),
    al: vuotoComeAssente(z.coerce.date()),
    /** striscia in cima a tutte le pagine del sito */
    banner: z.boolean().default(true),
    /** alla pubblicazione invia un'email agli iscritti agli avvisi */
    avvisa_iscritti: z.boolean().default(false),
    pubblicato: z.boolean().default(true),
  }),
});

export const collections = { categorie, marchi, prodotti, novita, approfondimenti, corsi, promozioni };
