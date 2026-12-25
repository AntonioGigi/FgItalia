/** Sezione "Recensioni" del pannello: controllo, pubblicazione e risposta */
export interface RecensionePannello {
  id: string;
  prodotto: string;
  titolo: string;
  ordine: string;
  nome: string;
  voto: number;
  testo: string;
  creata: string;
  stato: 'in_attesa' | 'pubblicata' | 'rifiutata';
  motivo?: string;
  risposta?: { testo: string; data: string };
}
export const STATI_RECENSIONE = { in_attesa: 'Da controllare', pubblicata: 'Sul sito', rifiutata: 'Rifiutata' } as const;
/** Gli stessi di MOTIVI_RIFIUTO in server/lib/recensioni.ts */
export const MOTIVI = {
  offensiva: 'Insulti o contenuti illeciti',
  dati: 'Dati personali o sanitari',
  promesse: 'Promesse di guarigione',
  estranea: 'Non parla del prodotto',
} as const;

export const stelle = (voto: number) => `<span class="stelle" role="img" aria-label="${voto} su 5">${'★'.repeat(voto)}<i>${'★'.repeat(5 - voto)}</i></span>`;

/** Corpo della riga aperta: testo, risposta e pulsanti */
export function corpoRecensione(r: RecensionePannello, escape: (t: unknown) => string) {
  const id = escape(r.id);
  return `<div class="messaggio__corpo recensione" data-recensione-corpo="${id}">
    <blockquote>${escape(r.testo).replace(/\n/g, '<br>')}</blockquote>
    ${r.motivo ? `<p>Rifiutata perché: <strong>${escape(MOTIVI[r.motivo as keyof typeof MOTIVI] ?? r.motivo)}</strong></p>` : ''}
    <label><span>La tua risposta (facoltativa, compare sotto la recensione)</span><textarea rows="2" maxlength="1000" data-risposta>${escape(r.risposta?.testo)}</textarea></label>
    <div class="messaggio__azioni">
      ${r.stato === 'pubblicata' ? `<button type="button" class="pulsante pulsante--primario" data-recensione="risposta">Salva la risposta</button>` : `<button type="button" class="pulsante pulsante--primario" data-recensione="pubblicata">Pubblica sul sito</button>`}
      ${
        r.stato === 'rifiutata'
          ? ''
          : `<label class="recensione__rifiuto"><span>${r.stato === 'pubblicata' ? 'Togli dal sito perché' : 'Rifiuta perché'}</span><select data-motivo><option value="">Scegli il motivo…</option>${Object.entries(MOTIVI).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
      <button type="button" class="pulsante pulsante--contorno" data-recensione="rifiutata">${r.stato === 'pubblicata' ? 'Togli' : 'Rifiuta'}</button>`
      }
      <button type="button" class="pulsante pulsante--contorno" data-apri="${escape(r.ordine)}">Vedi l’ordine</button>
      <button type="button" class="collegamento elimina" data-recensione="elimina">Elimina</button>
    </div>
    <p class="esito" role="status" data-esito-recensione hidden></p>
  </div>`;
}
