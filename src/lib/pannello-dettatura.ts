/**
 * "Detta il preventivo" nel pannello: il browser trascrive la voce (gratis, senza chiavi), src/lib/dettatura.ts
 * capisce cliente, prodotti e condizioni, e qui si controlla tutto prima di metterlo nel preventivo.
 */
import { euro } from './negozio';
import { interpretaDettatura, type ClienteDettabile, type Dettatura, type ProdottoDettabile } from './dettatura';

const escape = (t: unknown) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const prezzoTesto = (n: number | null | undefined) => (n == null ? 'prezzo da scrivere' : `${euro(Math.round(n * 100))} + IVA`);

/** Il minimo del riconoscimento vocale del browser (non è ancora nei tipi di TypeScript) */
interface Riconoscimento {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Finestra = { SpeechRecognition?: new () => Riconoscimento; webkitSpeechRecognition?: new () => Riconoscimento };

export interface RigaScelta {
  id: string;
  titolo: string;
  codice?: string;
  quantita: number;
  prezzo: number;
  sconto: number;
}

const ERRORI: Record<string, string> = {
  'not-allowed': 'Il microfono è bloccato: tocca il lucchetto accanto all’indirizzo del sito e consentilo.',
  'service-not-allowed': 'Il riconoscimento vocale è disattivato su questo dispositivo: scrivi la frase qui sotto.',
  'audio-capture': 'Non trovo un microfono: collegalo oppure scrivi la frase qui sotto.',
  network: 'Per trascrivere la voce serve internet: riprova o scrivi la frase qui sotto.',
  'no-speech': 'Non ho sentito nulla: premi di nuovo e parla vicino al microfono.',
};

export function dettaturaPreventivo(
  box: HTMLElement,
  strumenti: () => Promise<{ prodotti: ProdottoDettabile[]; clienti: ClienteDettabile[] }>,
  inserisci: (d: Dettatura, righe: RigaScelta[]) => void,
) {
  const $ = <T extends HTMLElement>(sel: string) => box.querySelector<T>(sel)!;
  const frase = $<HTMLTextAreaElement>('[data-frase]');
  const microfono = $<HTMLButtonElement>('[data-microfono]');
  const stato = $('[data-stato-dettatura]');
  const capito = $('[data-capito]');
  const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as Finestra;
  const Voce = SpeechRecognition ?? webkitSpeechRecognition;
  let ascolto: Riconoscimento | undefined;
  let letto: Dettatura | undefined;

  const avvisa = (testo: string, errore = false) => {
    stato.textContent = testo;
    stato.dataset.errore = String(errore);
  };
  function disegnaMicrofono() {
    microfono.setAttribute('aria-pressed', String(!!ascolto));
    microfono.querySelector('span')!.textContent = ascolto ? 'Ho finito' : frase.value.trim() ? 'Continua a dettare' : 'Inizia a parlare';
  }

  function ascolta() {
    if (!Voce) return;
    const r = new Voce();
    const prima = frase.value.trim();
    let errore = '';
    r.lang = 'it-IT';
    // su Android l'ascolto continuo ripete le parole: lì si ferma alla pausa e si preme di nuovo per aggiungere
    r.continuous = !/Android/i.test(navigator.userAgent);
    r.interimResults = true;
    r.onresult = (e) => {
      const detto = Array.from(e.results, (x) => x[0].transcript.trim()).filter(Boolean).join(' ');
      frase.value = [prima, detto].filter(Boolean).join(', ');
    };
    r.onerror = (e) => (errore = e.error === 'aborted' ? '' : (ERRORI[e.error] ?? 'La trascrizione si è interrotta: riprova o scrivi la frase.'));
    r.onend = () => {
      if (ascolto !== r) return;
      ascolto = undefined;
      disegnaMicrofono();
      if (errore) avvisa(errore, true);
      else if (frase.value.trim()) void leggi();
      else avvisa('Non ho sentito nulla: riprova.', true);
    };
    ascolto = r;
    try {
      r.start();
      avvisa('Ti ascolto… quando hai finito premi “Ho finito”.');
    } catch {
      ascolto = undefined;
      avvisa(ERRORI.network, true);
    }
    disegnaMicrofono();
  }

  async function leggi() {
    if (!frase.value.trim()) return avvisa('Detta o scrivi prima la frase.', true);
    const { prodotti, clienti } = await strumenti();
    letto = interpretaDettatura(frase.value, prodotti, clienti);
    disegnaCapito();
  }

  function disegnaCapito() {
    if (!letto) return void (capito.hidden = true);
    const d = letto;
    const chi = d.registrato ? d.registrato.fatturazione.ragioneSociale || d.registrato.nome : [d.ragioneSociale, d.nome].filter((x, i, a) => x && a.indexOf(x) === i).join(' – ');
    const condizioni = [
      d.email && escape(d.email),
      d.telefono && escape(d.telefono),
      d.spedizione != null && `spedizione ${d.spedizione ? euro(Math.round(d.spedizione * 100)) : 'inclusa'}`,
      d.validitaGiorni && `valido ${d.validitaGiorni} giorni`,
      d.note && `nota: ${escape(d.note)}`,
    ].filter(Boolean);
    capito.hidden = false;
    capito.innerHTML = `
      <h3>Ho capito così</h3>
      ${chi ? `<p><strong>${escape(chi)}</strong>${d.registrato ? ' · cliente già registrato, uso i suoi dati' : ''}</p>` : ''}
      ${condizioni.length ? `<p>${condizioni.join(' · ')}</p>` : ''}
      <ul class="dettatura__voci">${d.voci
        .map(
          (v, i) => `<li data-detta="${i}">
            <label class="dettatura__q"><span>Q.tà</span><input data-quanti inputmode="numeric" value="${v.quantita}" /></label>
            <label class="dettatura__prodotto"><span>Hai detto “${escape(v.detto)}”</span><select data-quale>
              ${v.trovati.map((p) => `<option value="${escape(p.id)}">${escape(p.titolo)} – ${prezzoTesto(p.prezzo)}</option>`).join('')}
              <option value="">Voce libera: ${escape(v.detto)}</option></select></label>
            <span class="dettatura__prezzo">${[v.prezzo != null && `a ${prezzoTesto(v.prezzo)}`, v.sconto && `sconto ${String(v.sconto).replace('.', ',')}%`].filter(Boolean).join(', ')}</span>
            <button type="button" data-scarta aria-label="Togli ${escape(v.detto)}">✕</button></li>`,
        )
        .join('')}</ul>
      ${d.voci.length ? '' : '<p>Nessun prodotto riconosciuto.</p>'}
      <div class="azioni-preventivo"><button type="button" class="pulsante pulsante--primario" data-inserisci>Metti nel preventivo</button></div>`;
    avvisa(d.voci.length || chi || condizioni.length ? 'Controlla, poi metti tutto nel preventivo. Se qualcosa non torna, correggi la frase e premi “Rileggi la frase”.' : 'Non ho trovato né cliente né prodotti: prova con una frase come l’esempio.', !d.voci.length && !chi && !condizioni.length);
  }

  capito.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b || !letto) return;
    if (b.hasAttribute('data-scarta')) return b.closest('li')!.remove();
    const righe = [...capito.querySelectorAll<HTMLElement>('[data-detta]')].map((li): RigaScelta => {
      const v = letto!.voci[Number(li.dataset.detta)];
      const p = v.trovati.find((x) => x.id === li.querySelector<HTMLSelectElement>('[data-quale]')!.value);
      return {
        id: p?.id ?? '',
        titolo: p?.titolo ?? v.detto,
        codice: p?.codice ?? undefined,
        quantita: Math.max(1, Math.round(Number(li.querySelector<HTMLInputElement>('[data-quanti]')!.value)) || 1),
        prezzo: v.prezzo ?? p?.prezzo ?? NaN,
        sconto: v.sconto ?? 0,
      };
    });
    inserisci(letto, righe);
    const mancano = righe.filter((r) => Number.isNaN(r.prezzo)).length;
    azzera();
    avvisa(mancano ? `Fatto. ${mancano === 1 ? 'Manca un prezzo' : `Mancano ${mancano} prezzi`}: scrivilo qui sotto tra i prodotti.` : 'Fatto: controlla i campi qui sotto e salva.');
  });

  function azzera() {
    const r = ascolto;
    ascolto = undefined;
    r?.abort();
    letto = undefined;
    frase.value = '';
    capito.hidden = true;
    capito.innerHTML = '';
    avvisa('');
    disegnaMicrofono();
  }

  microfono.hidden = !Voce;
  $('[data-senza-voce]').hidden = !!Voce;
  microfono.addEventListener('click', () => (ascolto ? ascolto.stop() : ascolta()));
  $('[data-leggi-frase]').addEventListener('click', () => (ascolto ? ascolto.stop() : void leggi()));
  frase.addEventListener('input', disegnaMicrofono);
  return { azzera };
}
