import { calcolaFinanziamento, TIPI_FINANZIAMENTO, type Finanziamento } from '../../src/lib/finanziamenti';
import { euro } from '../../src/lib/negozio';
import { sito } from '../../src/lib/sito';
import type { DatiFatturazione } from './clienti';
import { STATI, type Ordine } from './ordini';
import { creaLettera, creaPdf, type SoluzionePdf } from './pdf';
import type { Preventivo } from './pratiche';

/** PDF dei preventivi e dei riepiloghi d'ordine, per l'area clienti e per il pannello */

export const dataBreve = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Rome' }).format(new Date(iso));

const intestatario = (nome: string, email: string, f: DatiFatturazione & { nome?: string; codiceSdiPec?: string }, telefono?: string) =>
  [
    f.ragioneSociale || nome,
    f.ragioneSociale && f.ragioneSociale !== nome ? `Alla c.a. di ${nome}` : undefined,
    f.via,
    [f.cap, f.citta, f.provincia && `(${f.provincia})`].filter(Boolean).join(' ') || undefined,
    f.partitaIva && `P.IVA ${f.partitaIva}`,
    f.codiceFiscale && `C.F. ${f.codiceFiscale}`,
    f.codiceSdi ? `Codice SDI ${f.codiceSdi}` : f.pec ? `PEC ${f.pec}` : f.codiceSdiPec && `SDI/PEC ${f.codiceSdiPec}`,
    [email, telefono].filter(Boolean).join(' · ') || undefined,
  ].filter((r): r is string => !!r);

const percento = (n: number) => `${String(n).replace('.', ',')}%`;

/** Riquadro (e piano) di una soluzione di pagamento per il PDF del preventivo */
function soluzionePdf(f: Finanziamento, p: Preventivo): SoluzionePdf | null {
  const c = calcolaFinanziamento(f, p);
  if ('errore' in c) return null;
  const tipo = TIPI_FINANZIAMENTO[f.tipo];
  const iva = tipo.ivaEsclusa ? ' + IVA' : '';
  const spese = [f.speseIniziali && `spese iniziali ${euro(Math.round(f.speseIniziali * 100))}`, f.speseRata && `${euro(Math.round(f.speseRata * 100))} di spese per ogni rata`].filter(Boolean);
  const rate = (n: number) => `${n} ${tipo.ivaEsclusa ? (n === 1 ? 'canone' : 'canoni') : n === 1 ? 'rata' : 'rate'}`;
  return {
    titolo: `${tipo.nome} · ${f.mesi} mesi`,
    etichettaRata: `${tipo.rata} mensile`,
    rata: euro(c.rataCent),
    sottoRata: tipo.ivaEsclusa ? '+ IVA' : 'IVA inclusa nel prezzo',
    righe: [
      `${f.importo != null ? f.descrizione || 'Importo' : 'Importo del preventivo'}: ${euro(c.importoCent)}${iva}`,
      [c.anticipoCent && `Anticipo ${percento(f.anticipo)}: ${euro(c.anticipoCent)}${iva}`, `${rate(f.mesi)} da ${euro(c.rataCent)}${iva}`, c.riscattoCent && `riscatto finale ${percento(f.riscatto)}: ${euro(c.riscattoCent)}${iva}`]
        .filter(Boolean)
        .join(' · '),
      ...(spese.length ? [`Oltre a ${spese.join(' e ')}`] : []),
      ...(f.tipo === 'prestito' ? [`Totale da pagare ${euro(c.totaleCent)} · TAN ${percento(c.tan!)} · TAEG indicativo ${percento(c.taeg ?? c.tan!)}`] : []),
    ],
    ...(f.pianoInPdf && {
      piano:
        f.tipo === 'noleggio'
          ? {
              colonne: ['N.', 'Canone', 'Totale pagato', 'Canoni residui'],
              righe: c.piano.map((r) => [String(r.numero), ...[r.rataCent, r.pagatoCent, r.residuoCent].map(euro)]),
            }
          : {
              colonne: ['N.', tipo.rata, 'Quota capitale', 'Quota interessi', 'Debito residuo'],
              righe: c.piano.map((r) => [String(r.numero), ...[r.rataCent, r.capitaleCent!, r.interessiCent!, r.residuoCent].map(euro)]),
            },
    }),
  };
}

export function pdfPreventivo(p: Preventivo, origine?: string) {
  const scadenza = dataBreve(`${p.validoFino}T12:00:00`);
  const daFgitalia = p.autore === 'fgitalia';
  const finanziamenti = (p.finanziamenti ?? []).map((f) => soluzionePdf(f, p)).filter((f): f is SoluzionePdf => !!f);
  return creaPdf(
    {
      titolo: 'Preventivo',
      numero: p.numero,
      data: dataBreve(p.creato),
      dettagli: [{ etichetta: 'Valido fino al', valore: scadenza }, ...(p.referente ? [{ etichetta: 'Referente', valore: p.referente.nome }] : [])],
      intestatario: intestatario(p.cliente.nome, p.cliente.email, p.cliente.fatturazione, p.cliente.telefono),
      colonnaPrezzo: 'Prezzo unit.',
      righe: [
        ...p.righe.map((r) => ({
          descrizione: r.titolo,
          codice: r.codice,
          quantita: r.quantita,
          unitarioCent: r.nettoCent,
          totaleCent: r.totaleNettoCent,
          ...(r.sconto && r.listinoCent && { sconto: r.sconto, listinoTotaleCent: r.listinoCent * r.quantita }),
        })),
        ...(p.spedizioneNettoCent
          ? [{ descrizione: 'Spedizione con corriere', quantita: 1, unitarioCent: p.spedizioneNettoCent, totaleCent: p.spedizioneNettoCent }]
          : []),
      ],
      iva: { aliquota: '22%', imponibileCent: p.imponibileCent, impostaCent: p.ivaCent },
      totali: [
        { etichetta: 'Imponibile', cent: p.imponibileCent },
        { etichetta: 'IVA 22%', cent: p.ivaCent },
        { etichetta: 'Totale IVA inclusa', cent: p.totaleCent, forte: true },
      ],
      finanziamenti,
      note: [
        ...(finanziamenti.length
          ? ['Le soluzioni di pagamento sono simulazioni indicative e non costituiscono offerta contrattuale: importi, tassi e condizioni definitivi sono quelli della società finanziaria, che valuta e approva la richiesta.']
          : []),
        ...(p.referente
          ? [`Il tuo referente: ${[p.referente.nome, p.referente.telefono && `tel. ${p.referente.telefono}`, p.referente.email].filter(Boolean).join(' · ')}.`]
          : []),
        ...(p.note ? [daFgitalia ? p.note : `Note del cliente: ${p.note}`] : []),
        ...(p.spedizioneNettoCent ? [] : [daFgitalia ? 'Spedizione inclusa.' : 'Spedizione gratuita in tutta Italia.']),
        `Prezzi in euro, IVA esclusa salvo dove indicato. Offerta valida fino al ${scadenza} salvo esaurimento scorte. Per confermare l’ordine ${daFgitalia ? '' : 'puoi acquistare dal sito, '}rispondi a ${sito.email}${sito.telefono ? ` o chiama il ${sito.telefono}` : ''} indicando il numero del preventivo.`,
        'Il preventivo può essere presentato per richieste di finanziamento o leasing. I prodotti sono destinati a operatori del settore sanitario.',
      ],
    },
    origine,
  );
}

export function pdfRiepilogo(o: Ordine, origine?: string) {
  const f = o.fatturazione;
  return creaPdf(
    {
      titolo: 'Riepilogo ordine',
      numero: o.numero,
      data: dataBreve(o.creato),
      dettagli: [
        { etichetta: 'Stato', valore: STATI[o.stato] },
        { etichetta: 'Pagamento', valore: o.pagato ? 'Pagato online' : 'In attesa di pagamento' },
      ],
      intestatario: intestatario(f.nome || o.cliente.nome, o.cliente.email, f),
      colonnaPrezzo: 'Prezzo IVA incl.',
      righe: [
        ...o.righe.map((r) => ({ descrizione: r.titolo, quantita: r.quantita, unitarioCent: r.unitarioCent, totaleCent: r.totaleCent })),
        ...(o.totali.spedizioneCent
          ? [{ descrizione: 'Spedizione con corriere', quantita: 1, unitarioCent: o.totali.spedizioneCent, totaleCent: o.totali.spedizioneCent }]
          : []),
      ],
      totali: [{ etichetta: 'Totale IVA inclusa', cent: o.totali.totaleCent, forte: true }],
      note: ['Documento di riepilogo, non valido ai fini fiscali. La fattura elettronica viene emessa tramite il Sistema di Interscambio.'],
    },
    origine,
  );
}

/**
 * Lettera di autorizzazione al trattamento dei dati personali (art. 29 GDPR e art. 2-quaterdecies
 * del Codice privacy) per un collaboratore del pannello: da stampare, firmare e conservare.
 */
export function pdfLetteraPrivacy(c: { nome: string; email: string }, adesso = new Date()) {
  const titolare = `${sito.ragione_sociale}, ${sito.indirizzo}, ${sito.cap} ${sito.citta} (${sito.provincia}), P.IVA ${sito.piva}`;
  return creaLettera({
    titolo: 'Autorizzazione al trattamento dei dati personali',
    sottotitolo: 'ai sensi dell’art. 29 del Regolamento UE 2016/679 (GDPR) e dell’art. 2-quaterdecies del D.Lgs. 196/2003',
    luogoData: `${sito.citta}, ${dataBreve(adesso.toISOString())}`,
    destinatario: [`Gent.le ${c.nome}`, c.email],
    paragrafi: [
      `${titolare}, in qualità di Titolare del trattamento, La autorizza a trattare i dati personali di clienti e potenziali clienti ai quali ha accesso attraverso il pannello di gestione del sito ${sito.nome_breve} (ordini, preventivi, richieste di assistenza e messaggi), esclusivamente per lo svolgimento della Sua attività di collaborazione commerciale e di assistenza.`,
      'Nel trattare i dati Lei si impegna a:',
      '• usarli solo per le finalità sopra indicate e secondo le istruzioni del Titolare, senza comunicarli o diffonderli a terzi;',
      '• accedere al pannello solo con le Sue credenziali personali (email, password e verifica in due passaggi), che non deve cedere a nessuno, e uscire dal pannello quando usa un dispositivo condiviso;',
      '• non copiare, scaricare o conservare i dati fuori dal pannello, se non quanto strettamente necessario (ad esempio il PDF di un preventivo da consegnare al cliente);',
      '• avvisare subito il Titolare in caso di smarrimento del telefono o del computer, di sospetto accesso da parte di altri o di qualsiasi violazione dei dati;',
      '• mantenere la riservatezza sui dati anche dopo la fine della collaborazione.',
      'Le operazioni svolte nel pannello vengono registrate (data, ora, azione e indirizzo IP) e conservate per 12 mesi, per la sicurezza dei dati e per verificare il rispetto di queste istruzioni.',
      'L’autorizzazione vale per tutta la durata della collaborazione e decade automaticamente alla sua conclusione o con la disattivazione dell’account; il Titolare può modificarla o revocarla in qualsiasi momento.',
    ],
    firme: [
      { etichetta: 'Il Titolare del trattamento', nome: sito.ragione_sociale },
      { etichetta: 'Per presa visione e accettazione', nome: c.nome },
    ],
  });
}
