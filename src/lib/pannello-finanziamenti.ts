/**
 * Parte del pannello che riguarda leasing, noleggio e prestito:
 * le soluzioni dentro un preventivo e le tabelle dei coefficienti nelle Impostazioni.
 */
import { euro } from './negozio';
import {
  calcolaFinanziamento,
  coefficienteDaTabella,
  TIPI_FINANZIAMENTO,
  type Finanziamento,
  type TabellaCoefficienti,
  type TipoFinanziamento,
} from './finanziamenti';

const escape = (t: unknown) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** "10.000", "1.234,50" o "1234.5" → numero. Vuoto o illeggibile → NaN */
export const leggiImporto = (v: string) => {
  const pulito = v.trim().replace(/[€%\s]/g, '');
  if (!pulito) return NaN;
  // punti ogni tre cifre: sono le migliaia
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/.test(pulito)) return Number(pulito.replace(/\./g, '').replace(',', '.'));
  return Number(pulito.replace(',', '.'));
};
/** I coefficienti hanno anche tre o più decimali: il punto è sempre la virgola */
const leggiDecimale = (v: string) => (v.trim() ? Number(v.trim().replace(/[%\s]/g, '').replace(',', '.')) : NaN);
const inCampo = (n: number | null | undefined, decimali = 2) =>
  n != null && Number.isFinite(n) ? String(Math.round(n * 10 ** decimali) / 10 ** decimali).replace('.', ',') : '';
const pct = (n: number) => `${inCampo(n)}%`;
const opzioni = (voci: [string, string][], scelta: string) =>
  voci.map(([v, t]) => `<option value="${escape(v)}" ${v === scelta ? 'selected' : ''}>${escape(t)}</option>`).join('');
const tipi = Object.keys(TIPI_FINANZIAMENTO) as TipoFinanziamento[];

type Totali = { imponibileCent: number; totaleCent: number };

export function soluzioniPreventivo(contenitore: HTMLElement, totali: () => Totali, cambiato: () => void) {
  let soluzioni: Finanziamento[] = [];
  let tabelle: TabellaCoefficienti[] = [];
  const pianiAperti = new WeakSet<Finanziamento>();

  /** solo le tabelle con almeno un coefficiente scritto */
  const tabelleDi = (tipo: TipoFinanziamento) => tabelle.filter((t) => t.tipo === tipo && t.righe.some((r) => r.coefficiente));
  const durate = (t: TabellaCoefficienti) => [...new Set(t.righe.filter((r) => r.coefficiente).map((r) => r.mesi))].sort((a, b) => a - b);
  const tabellaDi = (f: Finanziamento) => tabelleDi(f.tipo).find((t) => t.id === f.tabella);

  function usaTabella(f: Finanziamento, t: TabellaCoefficienti) {
    const possibili = durate(t);
    Object.assign(f, { tabella: t.id, anticipo: t.anticipo, riscatto: t.riscatto, speseIniziali: t.speseIniziali, speseRata: t.speseRata });
    if (!possibili.includes(f.mesi)) f.mesi = possibili.includes(48) ? 48 : possibili[0];
  }

  /** il coefficiente di tabella dipende dallo scaglione, quindi segue l'importo mentre il preventivo cambia */
  function seguiTabella(f: Finanziamento) {
    const t = tabellaDi(f);
    if (!t) return;
    const base = f.importo != null ? f.importo : (TIPI_FINANZIAMENTO[f.tipo].ivaEsclusa ? totali().imponibileCent : totali().totaleCent) / 100;
    f.coefficiente = coefficienteDaTabella(t, f.mesi, base * (1 - (f.anticipo || 0) / 100)) ?? NaN;
  }

  const calcola = (f: Finanziamento) => calcolaFinanziamento(f, totali());

  function esito(f: Finanziamento) {
    const c = calcola(f);
    const { rata, ivaEsclusa } = TIPI_FINANZIAMENTO[f.tipo];
    if ('errore' in c) {
      const fuoriTabella = tabellaDi(f) && Number.isNaN(f.coefficiente) && c.errore.startsWith('Manca');
      return `<p class="finanziamento__manca">${escape(fuoriTabella ? 'La tabella non ha un coefficiente per questo importo: scrivilo tu.' : c.errore)}</p>`;
    }
    const iva = ivaEsclusa ? ' + IVA' : '';
    const voci = [
      ['Importo', euro(c.importoCent) + iva],
      ...(c.anticipoCent ? [[`Anticipo ${pct(f.anticipo)}`, euro(c.anticipoCent)], ['Finanziato', euro(c.finanziatoCent)]] : []),
      ...(c.riscattoCent ? [[`Riscatto ${pct(f.riscatto)}`, euro(c.riscattoCent)]] : []),
      ['Totale pagato', euro(c.totaleCent) + iva],
      ...(c.interessiCent != null ? [['Interessi', euro(c.interessiCent)]] : []),
      ...(c.tan != null ? [['TAN', pct(c.tan)]] : []),
      ...(c.taeg != null ? [['TAEG', pct(c.taeg)]] : []),
    ];
    return `<p class="finanziamento__rata"><span>${rata} mensile</span><strong>${euro(c.rataCent)}</strong>${iva ? '<small>+ IVA</small>' : ''}</p>
      <dl>${voci.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      ${c.avviso ? `<p class="finanziamento__manca">${escape(c.avviso)}</p>` : ''}`;
  }

  function piano(f: Finanziamento) {
    const c = calcola(f);
    if ('errore' in c) return '';
    const noleggio = f.tipo === 'noleggio';
    const colonne = noleggio ? ['N.', 'Canone', 'Totale pagato', 'Canoni residui'] : ['N.', TIPI_FINANZIAMENTO[f.tipo].rata, 'Capitale', 'Interessi', 'Debito residuo'];
    const righe = c.piano.map((r) => [r.numero, ...(noleggio ? [r.rataCent, r.pagatoCent, r.residuoCent] : [r.rataCent, r.capitaleCent!, r.interessiCent!, r.residuoCent]).map(euro)]);
    return `<table><thead><tr>${colonne.map((t) => `<th scope="col">${t}</th>`).join('')}</tr></thead>
      <tbody>${righe.map((r) => `<tr>${r.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  const durataLibera = (f: Finanziamento) =>
    `<label><span>Durata (mesi)</span><input data-fin="mesi" inputmode="numeric" value="${inCampo(f.mesi, 0)}" placeholder="48" /></label>`;

  function scheda(f: Finanziamento, i: number) {
    const t = tabellaDi(f);
    const { nome, ivaEsclusa } = TIPI_FINANZIAMENTO[f.tipo];
    const numero = (campo: keyof Finanziamento, etichetta: string, decimali = 2, segnaposto = '0') =>
      `<label><span>${etichetta}</span><input data-fin="${campo}" inputmode="decimal" value="${inCampo(f[campo] as number, decimali)}" placeholder="${segnaposto}" /></label>`;
    return `<div class="finanziamento" data-soluzione="${i}" role="group" aria-label="${nome}">
      <div class="finanziamento__testa"><h3>${nome}</h3><button type="button" class="collegamento elimina" data-togli-soluzione>Togli</button></div>
      <div class="campi">
        <label><span>Coefficienti</span><select data-fin="tabella">${opzioni([...tabelleDi(f.tipo).map((x): [string, string] => [x.id, x.nome]), ['', 'Scritti a mano']], t?.id ?? '')}</select></label>
        ${
          t
            ? `<label><span>Durata</span><select data-fin="mesi">${opzioni(durate(t).map((m): [string, string] => [String(m), `${m} mesi`]), String(f.mesi))}</select></label>`
            : durataLibera(f)
        }
        ${numero('coefficiente', 'Coefficiente (rata per 100 €)', 6, 'Es. 2,45')}
        <label><span>Cosa finanzi</span><select data-fin="cosa">${opzioni([['tutto', 'Tutto il preventivo'], ['altro', 'Un altro importo o prodotto']], f.importo == null ? 'tutto' : 'altro')}</select></label>
        ${
          f.importo == null
            ? ''
            : `<label><span>Prodotto o descrizione</span><input data-fin="descrizione" value="${escape(f.descrizione)}" placeholder="Anche fuori catalogo" /></label>
               ${numero('importo', `Importo (€, IVA ${ivaEsclusa ? 'esclusa' : 'inclusa'})`, 2, '0,00')}`
        }
      </div>
      <details class="finanziamento__altro" ${f.anticipo || f.riscatto || f.speseIniziali || f.speseRata ? 'open' : ''}>
        <summary>Anticipo${f.tipo === 'leasing' ? ', riscatto' : ''} e spese</summary>
        <div class="campi">
          ${numero('anticipo', 'Anticipo (%)')}
          ${f.tipo === 'leasing' ? numero('riscatto', 'Riscatto finale (%)') : ''}
          ${numero('speseIniziali', 'Spese iniziali (€)')}
          ${numero('speseRata', 'Spese per ogni rata (€)')}
        </div>
      </details>
      <div class="finanziamento__esito" data-esito-soluzione aria-live="polite">${esito(f)}</div>
      <details class="finanziamento__piano" data-piano ${pianiAperti.has(f) ? 'open' : ''}>
        <summary>${f.tipo === 'noleggio' ? 'Piano dei canoni' : 'Piano di ammortamento'}</summary>
        <div data-tabella-piano>${pianiAperti.has(f) ? piano(f) : ''}</div>
      </details>
      <label class="spunta"><input type="checkbox" data-fin="pianoInPdf" ${f.pianoInPdf ? 'checked' : ''} /> Metti il piano completo nel PDF</label>
    </div>`;
  }

  function disegna() {
    soluzioni.forEach(seguiTabella);
    contenitore.innerHTML = soluzioni.map(scheda).join('');
  }

  /** solo i risultati, senza toccare i campi in cui si sta scrivendo */
  function aggiorna() {
    contenitore.querySelectorAll<HTMLElement>('[data-soluzione]').forEach((el) => {
      const f = soluzioni[Number(el.dataset.soluzione)];
      if (!f) return;
      seguiTabella(f);
      const campo = el.querySelector<HTMLInputElement>('[data-fin="coefficiente"]')!;
      if (tabellaDi(f) && campo !== document.activeElement) campo.value = inCampo(f.coefficiente, 6);
      const nuovo = esito(f);
      const zona = el.querySelector('[data-esito-soluzione]')!;
      if (zona.innerHTML !== nuovo) zona.innerHTML = nuovo;
      if (pianiAperti.has(f)) el.querySelector('[data-tabella-piano]')!.innerHTML = piano(f);
    });
  }

  const soluzioneDi = (e: Event) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-soluzione]');
    return el ? soluzioni[Number(el.dataset.soluzione)] : undefined;
  };

  contenitore.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    const f = soluzioneDi(e);
    const nome = input.dataset.fin;
    if (!f || !nome || input.tagName === 'SELECT' || input.type === 'checkbox') return;
    if (nome === 'descrizione') f.descrizione = input.value;
    else if (nome === 'coefficiente') {
      f.coefficiente = leggiDecimale(input.value);
      if (f.tabella) {
        // cambiato a mano: vale solo per questo preventivo
        f.tabella = '';
        const el = input.closest('[data-soluzione]')!;
        el.querySelector<HTMLSelectElement>('[data-fin="tabella"]')!.value = '';
        // la durata torna libera: si cambia solo quel campo, così il cursore resta dov'è
        el.querySelector('[data-fin="mesi"]')!.closest('label')!.outerHTML = durataLibera(f);
      }
    } else if (nome === 'mesi') f.mesi = leggiDecimale(input.value);
    else if (nome === 'importo') f.importo = leggiImporto(input.value);
    else (f[nome as 'anticipo' | 'riscatto' | 'speseIniziali' | 'speseRata'] as number) = input.value.trim() ? leggiImporto(input.value) : 0;
    cambiato();
  });

  contenitore.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = soluzioneDi(e);
    const nome = input.dataset.fin;
    if (!f || !nome) return;
    if (nome === 'pianoInPdf') return void (f.pianoInPdf = input.checked);
    if (input.tagName !== 'SELECT') return;
    if (nome === 'tabella') {
      f.tabella = input.value;
      const t = tabellaDi(f);
      if (t) usaTabella(f, t);
    } else if (nome === 'mesi') f.mesi = Number(input.value);
    else if (nome === 'cosa') f.importo = input.value === 'altro' ? NaN : null;
    const indice = soluzioni.indexOf(f);
    disegna();
    cambiato();
    contenitore.querySelector<HTMLElement>(`[data-soluzione="${indice}"] [data-fin="${nome === 'cosa' && f.importo !== null ? 'descrizione' : nome}"]`)?.focus();
  });

  contenitore.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('[data-togli-soluzione]')) return;
    soluzioni = soluzioni.filter((f) => f !== soluzioneDi(e));
    disegna();
    cambiato();
  });

  // il piano (fino a 180 righe) si scrive solo quando lo si apre
  contenitore.addEventListener(
    'toggle',
    (e) => {
      const el = e.target as HTMLDetailsElement;
      const f = soluzioneDi(e);
      if (!f || !el.matches('[data-piano]')) return;
      if (el.open) pianiAperti.add(f);
      else pianiAperti.delete(f);
      el.querySelector('[data-tabella-piano]')!.innerHTML = el.open ? piano(f) : '';
    },
    true,
  );

  return {
    aggiorna,
    carica(salvate: Finanziamento[] = []) {
      soluzioni = structuredClone(salvate);
      contenitore.innerHTML = '';
      disegna();
    },
    /** le tabelle arrivano dopo il preventivo: un coefficiente già salvato non cambia se la tabella è stata aggiornata */
    impostaTabelle(nuove: TabellaCoefficienti[]) {
      tabelle = nuove;
      for (const f of soluzioni) {
        const salvato = f.coefficiente;
        if (!f.tabella) continue;
        seguiTabella(f);
        if (Number.isFinite(salvato) && (f.coefficiente !== salvato || !tabellaDi(f))) Object.assign(f, { tabella: '', coefficiente: salvato });
      }
      if (soluzioni.length) disegna();
    },
    aggiungi(tipo: TipoFinanziamento) {
      const f: Finanziamento = { tipo, tabella: '', mesi: 48, coefficiente: NaN, importo: null, descrizione: '', anticipo: 0, riscatto: 0, speseIniziali: 0, speseRata: 0, pianoInPdf: false };
      const t = tabelleDi(tipo)[0];
      if (t) usaTabella(f, t);
      soluzioni.push(f);
      disegna();
      cambiato();
      contenitore.lastElementChild?.querySelector<HTMLElement>(t ? '[data-fin="mesi"]' : '[data-fin="coefficiente"]')?.focus();
    },
    dati: () => soluzioni,
    /** primo problema da correggere prima di salvare */
    errore() {
      for (const [i, f] of soluzioni.entries()) {
        const c = calcola(f);
        if ('errore' in c) return `Finanziamento ${i + 1} (${TIPI_FINANZIAMENTO[f.tipo].nome}): ${c.errore}`;
      }
      return '';
    },
    riepilogo() {
      if (!soluzioni.length) return '';
      return `<h3>Finanziamento</h3><dl>${soluzioni
        .map((f) => {
          const c = calcola(f);
          return `<div><dt>${TIPI_FINANZIAMENTO[f.tipo].nome}${f.mesi > 0 ? `, ${f.mesi} mesi` : ''}</dt><dd>${'errore' in c ? '–' : `${euro(c.rataCent)}/mese`}</dd></div>`;
        })
        .join('')}</dl>`;
    },
  };
}

/** Editor delle tabelle nelle Impostazioni */
export function editorCoefficienti(contenitore: HTMLElement) {
  let tabelle: TabellaCoefficienti[] = [];

  const esempio = (c: number | null) => (c ? `${euro(Math.round(c * 10_000))}` : '–');
  const campo = (t: TabellaCoefficienti, nome: 'anticipo' | 'riscatto' | 'speseIniziali' | 'speseRata', etichetta: string) =>
    `<label><span>${etichetta}</span><input data-tab="${nome}" inputmode="decimal" value="${inCampo(t[nome] || null)}" placeholder="0" /></label>`;

  function disegna() {
    contenitore.innerHTML = tabelle
      .map(
        (t, i) => `<div class="coefficienti" data-indice="${i}" role="group" aria-label="${escape(t.nome || 'Nuova tabella')}">
        <div class="campi">
          <label><span>Nome della tabella</span><input data-tab="nome" value="${escape(t.nome)}" placeholder="Es. Leasing + nome finanziaria" /></label>
          <label><span>Tipo</span><select data-tab="tipo">${opzioni(tipi.map((x): [string, string] => [x, TIPI_FINANZIAMENTO[x].nome]), t.tipo)}</select></label>
        </div>
        <div class="coefficienti__righe">
          <div class="coefficienti__testa" aria-hidden="true"><span>Mesi</span><span>Fino a (€)</span><span>Coefficiente</span><span>Rata su 10.000 €</span><span></span></div>
          ${t.righe
            .map(
              (r, j) => `<div class="coefficienti__riga" data-riga="${j}">
              <input data-tab="mesi" inputmode="numeric" aria-label="Mesi" value="${inCampo(r.mesi, 0)}" />
              <input data-tab="finoA" inputmode="decimal" aria-label="Importo massimo in euro" value="${inCampo(r.finoA)}" placeholder="tutti" />
              <input data-tab="coefficiente" inputmode="decimal" aria-label="Coefficiente" value="${inCampo(r.coefficiente, 6)}" placeholder="da scrivere" />
              <output>${esempio(r.coefficiente)}</output>
              <button type="button" data-togli-riga aria-label="Togli la riga">✕</button>
            </div>`,
            )
            .join('')}
        </div>
        <button type="button" class="collegamento" data-aggiungi-riga>+ Aggiungi una durata o uno scaglione</button>
        <div class="campi">
          ${campo(t, 'anticipo', 'Anticipo (%)')}
          ${t.tipo === 'leasing' ? campo(t, 'riscatto', 'Riscatto (%)') : ''}
          ${campo(t, 'speseIniziali', 'Spese iniziali (€)')}
          ${campo(t, 'speseRata', 'Spese per rata (€)')}
        </div>
        <button type="button" class="collegamento elimina" data-togli-tabella>Elimina questa tabella</button>
      </div>`,
      )
      .join('');
  }

  const posto = (e: Event) => {
    const el = e.target as HTMLElement;
    const t = tabelle[Number(el.closest<HTMLElement>('[data-indice]')?.dataset.indice)];
    const j = el.closest<HTMLElement>('[data-riga]')?.dataset.riga;
    return { el, t, j: j === undefined ? -1 : Number(j) };
  };

  contenitore.addEventListener('input', (e) => {
    const { el, t, j } = posto(e);
    const input = el as HTMLInputElement;
    const nome = input.dataset.tab;
    if (!t || !nome) return;
    if (nome === 'nome') t.nome = input.value;
    else if (nome === 'tipo') {
      t.tipo = input.value as TipoFinanziamento;
      disegna();
    } else if (j >= 0) {
      const r = t.righe[j];
      const vuoto = !input.value.trim();
      if (nome === 'mesi') r.mesi = leggiDecimale(input.value);
      if (nome === 'finoA') r.finoA = vuoto ? null : leggiImporto(input.value);
      if (nome === 'coefficiente') {
        r.coefficiente = vuoto ? null : leggiDecimale(input.value);
        input.closest('[data-riga]')!.querySelector('output')!.textContent = esempio(r.coefficiente);
      }
    } else t[nome as 'anticipo'] = input.value.trim() ? leggiImporto(input.value) : 0;
  });

  contenitore.addEventListener('click', (e) => {
    const { el, t, j } = posto(e);
    if (!t) return;
    if (el.closest('[data-togli-riga]')) t.righe.splice(j, 1);
    else if (el.closest('[data-aggiungi-riga]')) t.righe.push({ mesi: t.righe.at(-1)?.mesi ?? 48, finoA: null, coefficiente: null });
    else if (el.closest('[data-togli-tabella]')) {
      if (!confirm(`Eliminare la tabella “${t.nome || 'senza nome'}”? I preventivi già fatti non cambiano.`)) return;
      tabelle.splice(tabelle.indexOf(t), 1);
    } else return;
    disegna();
  });

  return {
    carica(nuove: TabellaCoefficienti[]) {
      tabelle = structuredClone(nuove);
      disegna();
    },
    aggiungi() {
      tabelle.push({ id: `t-${Date.now().toString(36)}`, nome: '', tipo: 'leasing', anticipo: 0, riscatto: 0, speseIniziali: 0, speseRata: 0, righe: [{ mesi: 48, finoA: null, coefficiente: null }] });
      disegna();
      contenitore.lastElementChild?.querySelector<HTMLElement>('[data-tab="nome"]')?.focus();
    },
    /** i valori illeggibili (NaN) diventerebbero "vuoto" nel JSON: meglio fermarsi prima */
    dati() {
      for (const t of tabelle) {
        if ([t.anticipo, t.riscatto, t.speseIniziali, t.speseRata].some(Number.isNaN)) throw new Error(`${t.nome}: controlla anticipo, riscatto e spese.`);
        if (t.righe.some((r) => Number.isNaN(r.mesi) || Number.isNaN(r.finoA) || Number.isNaN(r.coefficiente)))
          throw new Error(`${t.nome || 'Tabella senza nome'}: c’è un numero che non riesco a leggere.`);
      }
      return tabelle;
    },
  };
}
