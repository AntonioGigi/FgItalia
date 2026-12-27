import azienda from '../data/azienda.json';
import contatti from '../data/contatti.json';
import home from '../data/home.json';
import negozio from '../data/negozio.json';

/** Un file per ogni voce di "Impostazioni del sito" nel pannello (public/admin/config.yml) */
export const sito = { ...azienda, ...contatti, ...negozio, ...home };

export const anniAttivita = new Date().getFullYear() - sito.anno_fondazione;

export const indirizzoCompleto = `${sito.indirizzo}, ${sito.cap} ${sito.citta} (${sito.provincia})`;

/** Numero di telefono pulito per i link tel: e wa.me */
export function soloCifre(numero: string): string {
  return numero.replace(/[^\d+]/g, '');
}

export function linkWhatsApp(messaggio = ''): string | undefined {
  if (!sito.whatsapp) return undefined;
  let numero = soloCifre(sito.whatsapp).replace(/^\+/, '');
  if (!numero.startsWith('39') && numero.length <= 10) numero = `39${numero}`;
  const testo = messaggio ? `?text=${encodeURIComponent(messaggio)}` : '';
  return `https://wa.me/${numero}${testo}`;
}

export function linkMappa(): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${sito.ragione_sociale} ${indirizzoCompleto}`)}`;
}

/** Restituisce l'handle Instagram (senza @) da un URL o da un nome utente */
export function handleInstagram(): string | undefined {
  if (!sito.instagram) return undefined;
  const m = sito.instagram.match(/instagram\.com\/([^/?#]+)/i);
  return (m ? m[1] : sito.instagram).replace(/^@/, '');
}

export function urlInstagram(): string | undefined {
  const handle = handleInstagram();
  return handle ? `https://www.instagram.com/${handle}/` : undefined;
}

export function urlFacebook(): string | undefined {
  if (!sito.facebook) return undefined;
  return /^https?:\/\//.test(sito.facebook) ? sito.facebook : `https://www.facebook.com/${sito.facebook}`;
}

/** Profilo social da un link completo o dal solo nome utente */
const profilo = (valore: string | undefined, base: string) =>
  !valore ? undefined : /^https?:\/\//.test(valore) ? valore : `${base}${valore.trim().replace(/^@/, '')}`;

/** I profili compilati nel pannello, nell'ordine in cui compaiono sul sito */
export const profiliSocial = (
  [
    { nome: 'Instagram', icona: 'instagram', url: urlInstagram() },
    { nome: 'Facebook', icona: 'facebook', url: urlFacebook() },
    { nome: 'TikTok', icona: 'tiktok', url: profilo(sito.tiktok, 'https://www.tiktok.com/@') },
    { nome: 'YouTube', icona: 'youtube', url: profilo(sito.youtube, 'https://www.youtube.com/@') },
    { nome: 'LinkedIn', icona: 'linkedin', url: profilo(sito.linkedin, 'https://www.linkedin.com/company/') },
  ] as const
).filter((s): s is typeof s & { url: string } => !!s.url);

export const formatoData = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });

export const statiDisponibilita = {
  disponibile: { etichetta: 'Disponibile', schema: 'https://schema.org/InStock' },
  su_ordinazione: { etichetta: 'Su ordinazione', schema: 'https://schema.org/PreOrder' },
  esaurito: { etichetta: 'Esaurito', schema: 'https://schema.org/OutOfStock' },
} as const;

const formatoEuro = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });

/** "€ 1.475,41" — i prezzi del catalogo sono IVA esclusa */
export function prezzo(valore: number | undefined): string | undefined {
  return valore ? formatoEuro.format(valore) : undefined;
}
