/**
 * Trasforma una frase dettata ("Preventivo per il dottor Rossi: due lettini Elite con sconto 10%, una magneto a
 * 1.500 euro, spedizione 50 euro, valido 15 giorni") nei campi del preventivo. Lavora solo con regole e con i
 * titoli del catalogo: niente servizi esterni e nessun costo. Quello che capisce va sempre confermato a schermo.
 */
export interface ProdottoDettabile {
  id: string;
  titolo: string;
  prezzo: number | null;
  codice: string | null;
  /** sottocategoria: a voce si dice "una tecar" anche se nel nome non c'è */
  tipo?: string;
}
export interface ClienteDettabile {
  nome: string;
  email: string;
  telefono?: string;
  fatturazione: Record<string, string | undefined>;
}
export interface VoceDettata {
  /** le parole riconosciute per questa riga */
  detto: string;
  quantita: number;
  /** prodotti del sito più simili, dal migliore; vuoto = voce libera */
  trovati: ProdottoDettabile[];
  /** euro IVA esclusa, solo se detto a voce */
  prezzo?: number;
  sconto?: number;
}
export interface Dettatura {
  /** cliente già registrato sul sito, se il nome corrisponde a uno solo */
  registrato?: ClienteDettabile;
  nome?: string;
  ragioneSociale?: string;
  email?: string;
  telefono?: string;
  voci: VoceDettata[];
  spedizione?: number;
  validitaGiorni?: number;
  note?: string;
}

const senzaAccenti = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const maiuscole = (t: string) => t.replace(/(^|[\s'’.-])(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());

// ——— numeri a parole ("millecinquecento" → 1500) ———
const UNITA = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici', 'diciassette', 'diciotto', 'diciannove'];
const DECINE = ['venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];

export function numeroAParole(parola: string): number | null {
  const p = senzaAccenti(parola.toLowerCase());
  if (!p) return 0;
  const mila = /^(.*?)(mille|mila)(.*)$/.exec(p);
  if (mila) {
    const prima = mila[2] === 'mille' ? (mila[1] ? null : 1) : numeroAParole(mila[1]);
    const dopo = numeroAParole(mila[3]);
    return prima && dopo != null ? prima * 1000 + dopo : null;
  }
  const cento = /^(.*?)cento(.*)$/.exec(p);
  if (cento) {
    const prima = cento[1] ? UNITA.indexOf(cento[1]) : 1;
    const dopo = numeroAParole(cento[2]);
    return prima > 0 && prima < 10 && dopo != null && dopo < 100 ? prima * 100 + dopo : null;
  }
  if (UNITA.includes(p)) return UNITA.indexOf(p);
  for (const [i, d] of DECINE.entries()) {
    if (p === d) return (i + 2) * 10;
    // ventuno, ventotto: cade la vocale
    const resto = p.startsWith(d) ? p.slice(d.length) : p.startsWith(d.slice(0, -1)) ? p.slice(d.length - 1) : '';
    const u = UNITA.indexOf(resto);
    if (u > 0 && u < 10) return (i + 2) * 10 + u;
  }
  return null;
}

/** "1.500", "1500,50", "1.234,5" → numero */
const cifra = (t: string) => Number(/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(',', '.'));
const N = String.raw`(\d+(?:\.\d{3})*(?:[.,]\d{1,2})?)`;

// ——— somiglianza con i titoli del catalogo ———
const VUOTE = new Set('di del dello della dei degli delle da dal con per a al allo alla il lo la i gli le e ed un uno una modello tipo marca pezzo pezzi quello quella'.split(' '));
/** come si dicono a voce i nomi inglesi del catalogo */
const SINONIMI: Record<string, string> = { sedia: 'chair', sedie: 'chair', torre: 'tower', barile: 'barrel', riformer: 'reformer', cadilac: 'cadillac', correttore: 'corrector' };
/** parole confrontabili: senza accenti né vocale finale (lettino = lettini), lettere e cifre separate (BACK4 = back 4) */
export const radici = (t: string) =>
  (senzaAccenti(t.toLowerCase()).replace(/(\d)[.,](?=\d)/g, '$1').match(/[a-z]+|\d+/g) ?? [])
    .filter((p) => !VUOTE.has(p))
    .map((p) => SINONIMI[p] ?? p)
    .map((p) => (p.length > 3 ? p.replace(/(che|chi|ghe|ghi)$/, (f) => f[0]).replace(/[aeio]+$/, '') : p));

function distanza(a: string, b: string): number {
  let riga = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const nuova = [i];
    for (let j = 1; j <= b.length; j++) nuova[j] = Math.min(riga[j] + 1, nuova[j - 1] + 1, riga[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    riga = nuova;
  }
  return riga[b.length];
}
/** quanto due radici si somigliano (0–1); i numeri devono essere uguali */
function simile(a: string, b: string): number {
  if (a === b) return 1;
  if (/\d/.test(a + b) || Math.min(a.length, b.length) < 4) return 0;
  if (a.startsWith(b) || b.startsWith(a)) return 0.85;
  const d = distanza(a, b);
  const lunga = Math.max(a.length, b.length);
  return d === 1 || (d === 2 && lunga >= 8) ? 1 - d / lunga : 0;
}

function indice(prodotti: ProdottoDettabile[]) {
  const titoli = prodotti.map((p) => ({ p, parole: [...new Set(radici(p.titolo))], tipo: radici(p.tipo ?? ''), codice: p.codice ? senzaAccenti(p.codice.toLowerCase()).replace(/[^a-z0-9]/g, '') : '' }));
  const quanti = new Map<string, number>();
  for (const t of titoli) for (const w of t.parole) quanti.set(w, (quanti.get(w) ?? 0) + 1);
  // le parole rare ("genesy") contano più di quelle comuni ("lettino")
  const peso = (w: string) => (quanti.has(w) ? Math.log(1 + titoli.length / quanti.get(w)!) : 2.5); // le parole mai viste pesano poco
  /** numeri che fanno parte di un nome ("genesy 600", "back 4") e quindi non sono quantità */
  const nomiConNumero = new Set<string>();
  for (const { p } of titoli) {
    const r = radici(p.titolo);
    r.forEach((w, i) => i && /^\d+$/.test(w) && nomiConNumero.add(`${r[i - 1]} ${w}`));
  }

  function cerca(detto: string): ProdottoDettabile[] {
    const chieste = [...new Set(radici(detto))];
    if (!chieste.length) return [];
    const compatto = senzaAccenti(detto.toLowerCase()).replace(/[^a-z0-9]/g, '');
    const totale = chieste.reduce((s, w) => s + peso(w), 0);
    return titoli
      .map(({ p, parole, tipo, codice }) => {
        if (codice.length >= 4 && compatto.includes(codice)) return { p, voto: 2 };
        const presi = new Set<string>();
        let trovato = 0;
        for (const w of chieste) {
          let meglio = 0;
          let quale = '';
          for (const t of parole) {
            const s = simile(w, t);
            if (s > meglio) [meglio, quale] = [s, t];
          }
          for (const t of tipo) meglio = Math.max(meglio, simile(w, t) * 0.8);
          if (quale) presi.add(quale);
          trovato += meglio * peso(w);
        }
        const inPiu = parole.filter((t) => !presi.has(t)).length / parole.length;
        return { p, voto: trovato / totale - inPiu * 0.15 };
      })
      .filter((x) => x.voto >= 0.45)
      .sort((a, b) => b.voto - a.voto || a.p.titolo.length - b.p.titolo.length)
      .slice(0, 6)
      .map((x) => x.p);
  }
  return { cerca, nomiConNumero };
}

const AZIENDA = /\b(studio|centro|clinica|poliambulatorio|ambulatorio|fisio\w*|palestra|farmacia|ospedale|casa di cura|asd|srl|srls|snc|sas|spa|societ[aà]|cooperativa|associazione)\b/i;

export function interpretaDettatura(frase: string, prodotti: ProdottoDettabile[] = [], clienti: ClienteDettabile[] = []): Dettatura {
  const esito: Dettatura = { voci: [] };
  const { cerca, nomiConNumero } = indice(prodotti);
  let t = ` ${frase.replace(/\s+/g, ' ').trim()} `;
  /** toglie dalla frase il pezzo riconosciuto e lascia una virgola, che separa ciò che resta */
  const prendi = (re: RegExp, usa: (m: RegExpExecArray) => void) => {
    const m = re.exec(t);
    if (!m) return;
    usa(m);
    t = `${t.slice(0, m.index)} , ${t.slice(m.index + m[0].length)}`;
  };

  prendi(/[\s,.;](?:aggiungi (?:una |come )?)?not[ae]\b\s*[:,]?\s*(.+)$/i, (m) => {
    const nota = m[1].trim();
    if (nota) esito.note = nota[0].toUpperCase() + nota.slice(1);
  });
  prendi(/\b(?:(?:e-?mail|mail|indirizzo)\s+)*([\w.+-]+)\s*(?:chiocciola|@)\s*([\w-]+(?:\s*(?:\bpunto\b|\.)\s*[\w-]+)+)/i, (m) => {
    esito.email = `${m[1]}@${m[2].replace(/\s*(?:\bpunto\b|\.)\s*/gi, '.')}`.toLowerCase();
  });
  prendi(/\b(?:numero di )?(?:telefono|cellulare|tel\.?|cell\.?)\s*:?\s*(\+?\d[\d ]{6,16}\d)/i, (m) => {
    esito.telefono = m[1].replace(/ /g, '');
  });

  // parole → cifre, ma non "uno/una", che spesso sono solo articoli
  t = t
    .replace(/(\d) punto (?=\d)/gi, '$1.') // "physiolaser 6 punto 0"
    .replace(/\bper ?cento\b/gi, '%')
    .replace(/\p{L}+/gu, (p) => {
      if (/^(uno|sei)$/i.test(p)) return p; // "sei" può essere il verbo: vale come numero solo prima di un nome, qui sotto
      const n = numeroAParole(p);
      return n == null ? p : String(n);
    })
    .replace(/\bsei(?=\s+(?:\p{L}{3,}|%|€))/giu, '6')
    // "mille e cinquecento", "2 mila"
    .replace(/\b(\d+)\s*mila\b/gi, (_, n) => String(Number(n) * 1000))
    .replace(/\b(\d+000) e (\d{1,3})\b(?=\s*(?:euro|€))/gi, (_, a, b) => String(Number(a) + Number(b)))
    .replace(/€\s*(\d[\d.,]*\d|\d)/g, '$1 euro')
    .replace(/€/g, ' euro ')
    .replace(/(\d+) euro e (\d{1,2})(?: centesimi\b|(?=\s*(?:[,.;]|$|l'uno|l’uno|cadaun|ciascun|più|poi|con|sconto)))/gi, (_, a, b) => `${a},${b.padStart(2, '0')} euro`)
    .replace(/(\d)\s*%/g, '$1 % ');

  prendi(/\b(?:con )?(?:la )?(?:offerta )?(?:valid\w+|scade(?:nza)?)\b[^\d,.;]{0,20}(\d+)\s*(giorn\w|settiman\w|mes\w)/i, (m) => {
    const giorni = Number(m[1]) * (/^s/i.test(m[2]) ? 7 : /^m/i.test(m[2]) ? 30 : 1);
    if (giorni >= 1 && giorni <= 365) esito.validitaGiorni = giorni;
  });
  prendi(/\b(?:e |con |più )?(?:la )?(?:spes[ae] di )?(?:spedizion[ei]|trasporto|consegna)\s*(?:è |a |di |da |:)?\s*(gratuit\w|gratis|inclus\w|compres\w)/i, () => (esito.spedizione = 0));
  prendi(new RegExp(String.raw`\b(?:e |con |più )?(?:la )?(?:spes[ae] di )?(?:spedizion[ei]|trasporto|consegna)\s*(?:è |a |di |da |:)?\s*${N}\s*(?:euro)?`, 'i'), (m) => (esito.spedizione = cifra(m[1])));
  let scontoTutto: number | undefined;
  prendi(/\b(?:e |con )?(?:uno? )?sconto (?:totale |generale |su tutto |su tutti i prodotti )(?:del |di |dell')?(\d+(?:[.,]\d+)?)\s*%?/i, (m) => (scontoTutto = cifra(m[1])));
  prendi(/\b(?:e |con )?(?:uno? )?(?:sconto )?(?:del |di |dell')?(\d+(?:[.,]\d+)?)\s*%?\s*(?:di sconto )?(?:su tutto|su tutti)\b/i, (m) => (scontoTutto = cifra(m[1])));

  // ——— cliente: da "per…" fino alla virgola o alla prima quantità ———
  prendi(
    /\b(?:(?:fammi |fai |prepara |crea |nuovo |un )*(?:preventivo|offerta)\s*(?:per|a|al|alla|allo|intestat\w (?:a|al|alla|allo))|(?:il )?client[ei]\s*(?:è|:)?|intestat\w (?:a|al|alla|allo)|^\s*per)\s+(.+?)(?=\s*(?:[,;:]|\.\s|$)|\s+(?:un|una|uno|un'\p{L}+|\d+|con|metti\w*|aggiungi\w*|inserisci\w*|vuole|vorrebbe|prodott\w|ci sono)\s)/iu,
    (m) => {
      const chi = m[1].replace(/^(?:il|lo|la|l'|l’)\s*/i, '').trim();
      if (!chi) return;
      const cercate = radici(chi);
      const uguali = clienti.filter((c) => {
        const parole = new Set(radici(`${c.nome} ${c.fatturazione.ragioneSociale ?? ''}`));
        return cercate.filter((w) => !/^(dottor|dottoress|dott|studi|centr|signor|sig)$/.test(w)).length > 0 && cercate.every((w) => /^(dottor|dottoress|dott|studi|centr|signor|sig)$/.test(w) || parole.has(w));
      });
      if (uguali.length === 1) esito.registrato = uguali[0];
      const parti = /^(.+?)\s+(?:di|del dottor|della dottoressa|del dott\.?)\s+(.+)$/i.exec(chi);
      if (AZIENDA.test(chi)) {
        esito.ragioneSociale = maiuscole(parti && AZIENDA.test(parti[1]) ? parti[1] : chi);
        esito.nome = maiuscole(parti && AZIENDA.test(parti[1]) ? parti[2] : chi);
      } else esito.nome = maiuscole(chi);
    },
  );

  // ——— prodotti: ogni quantità apre una riga nuova ———
  const parole = t.replace(/[;:]|[.,](?!\d)/g, ' , ').replace(/\b(un)'(?=\p{L})/giu, 'una ').split(/\s+/).filter(Boolean);
  const pezzi: string[][] = [[]];
  parole.forEach((p, i) => {
    const prima = parole[i - 1]?.toLowerCase() ?? ',';
    const dopo = parole[i + 1]?.toLowerCase() ?? '';
    if (p === ',' || /^(poi|inoltre|anche|più)$/i.test(p)) return void pezzi.push([]);
    const numero = /^\d+$/.test(p);
    const quantita =
      (numero || /^(un|uno|una)$/i.test(p)) &&
      !/^(euro|%|giorni|mesi|cm|mm|kg|w|watt|hz|mhz|ml|litri|canali|sezioni|snodi|pezzi|sconto|,|)$/.test(dopo) &&
      !/^(a|da|di|del|al|sconto|scontat[oaie]|prezzo|euro|codice|cod|modello|l'|l’)$/.test(prima) &&
      !(numero && nomiConNumero.has(`${radici(prima)[0] ?? ''} ${p}`));
    if (quantita && pezzi.at(-1)!.length) {
      if (/^(e|ed)$/i.test(prima)) pezzi.at(-1)!.pop();
      pezzi.push([]);
    }
    pezzi.at(-1)!.push(p);
  });

  for (const pezzo of pezzi) {
    let resto = ` ${pezzo.join(' ')} `;
    let prezzo: number | undefined;
    let sconto: number | undefined;
    const togli = (re: RegExp, usa: (m: RegExpExecArray) => void) => {
      const m = re.exec(resto);
      if (!m) return;
      usa(m);
      resto = `${resto.slice(0, m.index)} ${resto.slice(m.index + m[0].length)}`;
    };
    togli(/\s(?:e |con )?(?:(?:uno?|lo) )?(?:sconto|scontat\w)\s(?:del |di |al |dell'|a )?(\d+(?:[.,]\d+)?)\s*%?(?=\s)/i, (m) => (sconto = cifra(m[1])));
    if (sconto == null) togli(/\s(?:e |con )?(?:(?:il|un) )?(?:del |di |al )?(\d+(?:[.,]\d+)?)\s*%(?: di sconto)?(?=\s)/i, (m) => (sconto = cifra(m[1])));
    togli(new RegExp(String.raw`\s(?:a |da |di |per |al prezzo di |(?:il )?prezzo (?:di |è )?|costa )?${N}\s*euro(?:\s(?:l'uno|l'una|l’uno|l’una|cadaun\w|ciascun\w|al pezzo|più iva|\+ iva|iva esclusa))*(?=\s)`, 'i'), (m) => (prezzo = cifra(m[1])));
    if (prezzo == null) togli(new RegExp(String.raw`\s(?:a|al prezzo di|prezzo)\s${N}(?=\s*$)`, 'i'), (m) => (prezzo = cifra(m[1])));

    let quantita = 1;
    resto = resto.replace(/^\s*(?:(?:e|ed|con|allora|quindi|metti\w*|aggiungi\w*|inserisci\w*|voglio|vuole|vorrebbe|ci sono|prodott\w|preventivo|offerta|fammi|fai|di)\s)+/i, ' ');
    togli(/^\s*(\d+)\s(?:pezzi di |pezzi |confezioni di |x )?/i, (m) => (quantita = Number(m[1])));
    togli(/^\s*(?:un|uno|una|il|lo|la|i|gli|le)\s/i, () => {});
    togli(/\s(?:(\d+) pezzi|quantità (\d+))(?=\s)/i, (m) => (quantita = Number(m[1] ?? m[2])));
    const detto = resto.replace(/\s+(?:e|ed|con|a|di|l'uno|l'una|più iva|iva esclusa)\s*$/i, '').replace(/\s+/g, ' ').trim();

    if (!radici(detto).length) {
      // "…, con sconto del 10%": riguarda il prodotto detto prima
      const ultima = esito.voci.at(-1);
      if (ultima && prezzo != null) ultima.prezzo = prezzo;
      if (ultima && sconto != null) ultima.sconto = sconto;
      continue;
    }
    esito.voci.push({
      detto: detto[0].toUpperCase() + detto.slice(1),
      quantita: Math.min(9999, Math.max(1, quantita)),
      trovati: cerca(detto),
      ...(prezzo != null && { prezzo }),
      ...(sconto != null && sconto <= 100 && { sconto }),
    });
  }
  if (scontoTutto != null && scontoTutto <= 100) for (const v of esito.voci) v.sconto ??= scontoTutto;
  return esito;
}
