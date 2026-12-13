/**
 * Guida passo passo del simulatore BACK4: vignette a fumetto che indicano un elemento alla volta.
 * Non tocca la logica del simulatore: osserva lo schermo (viste visibili, colonne accese, potenza…)
 * e va avanti da sola quando l'utente ha fatto quello che la vignetta chiede.
 * Niente stili inline nell'HTML (Content Security Policy): le posizioni si impostano da script.
 */

export type Percorso = 'expert' | 'academy';

interface Passo {
  titolo: string;
  testo: string;
  /** elemento da evidenziare; se manca o non si vede, la vignetta compare al centro */
  bersaglio: () => Element | null | undefined;
  /** se c'è, il passo chiede un'azione e si completa da solo quando diventa vero */
  fatto?: () => boolean;
  /** in alternativa a fatto: il passo si completa quando questo valore cambia (es. la potenza) */
  valore?: () => string | null | undefined;
  /** il passo si salta se non serve (es. l'avviso già chiuso) */
  salta?: () => boolean;
  /** da fare prima di mostrare il passo */
  prepara?: () => void;
  /** dove mettere la vignetta se c'è posto (es. sopra, per non coprire un menu che si apre sotto) */
  preferisci?: 'sopra' | 'sotto';
}

const CHIAVE_VISTA = 'fgitalia-guida-back4';

export const guidaGiaVista = (): boolean => {
  try {
    return localStorage.getItem(CHIAVE_VISTA) === 'si';
  } catch {
    return true;
  }
};

export const segnaGuidaVista = () => {
  try {
    localStorage.setItem(CHIAVE_VISTA, 'si');
  } catch {
    // memoria del browser non disponibile: l'invito ricomparirà, pazienza
  }
};

const visibile = (e: Element | null | undefined): e is HTMLElement =>
  !!e && (e as HTMLElement).offsetParent !== null && e.getClientRects().length > 0;

export function creaGuida(radice: HTMLElement) {
  const $ = (s: string) => radice.querySelector<HTMLElement>(s);
  const primoVisibile = (s: string) => [...radice.querySelectorAll<HTMLElement>(s)].find(visibile);
  const vista = (nome: string) => !$(`[data-vista="${nome}"]`)?.hidden;
  const clicca = (s: string) => primoVisibile(s)?.click();
  const inCorso = () => radice.classList.contains('sim--in-corso');

  // il manipolo trascinato sul paziente
  let trascinato = false;
  let presoManipolo = false;
  const corpo = $('[data-corpo]');
  corpo?.addEventListener('pointerdown', (e) => (presoManipolo = !!(e.target as Element).closest('[data-elettrodo]')));
  corpo?.addEventListener('pointerup', () => {
    if (presoManipolo) trascinato = true;
    presoManipolo = false;
  });

  /** riporta lo schermo all'inizio: seduta ferma, finestre chiuse, schermata iniziale */
  function daCapo() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    radice.querySelector('.dispositivo--grande')?.classList.remove('dispositivo--grande');
    if (radice.classList.contains('sim--in-corso') || radice.classList.contains('sim--in-pausa')) clicca('[data-ferma]');
    if (visibile($('[data-scheda-info]'))) clicca('[data-chiudi-info]');
    if (visibile($('[data-impostazioni-vista]'))) clicca('[data-chiudi-impostazioni]');
    if (!vista('home')) clicca('[data-vai="home"]');
  }

  const avviso: Passo = {
    titolo: 'Un avviso della macchina',
    testo: 'Come quella vera, la BACK4 ricorda come agganciare gli elettrodi ai manipoli. Leggi e premi la spunta per chiudere.',
    bersaglio: () => $('.cautela__box'),
    fatto: () => !!$('[data-cautela]')?.hidden,
    salta: () => !!$('[data-cautela]')?.hidden,
  };

  const avvia: Passo = {
    titolo: 'Avvia la seduta',
    testo: 'Premi ▶ per partire. Nel simulatore il tempo scorre 10 volte più veloce, così vedi una seduta intera in pochi secondi.',
    bersaglio: () => primoVisibile('[data-avvia]'),
    fatto: inCorso,
  };

  const risultato: Passo = {
    titolo: 'Guarda cosa succede',
    testo:
      'Muovi il manipolo durante la seduta: nella figura il calore cresce dove passi, e a destra vedi quali tessuti stai raggiungendo. Con ⏸ metti in pausa, con ■ fermi.',
    bersaglio: () => $('.pannello-sim--corpo'),
  };

  const PERCORSI: Record<Percorso, Passo[]> = {
    expert: [
      {
        titolo: 'Modalità Expert',
        testo: 'Tocca EXPERT: è la modalità in cui scegli tu correnti, potenza e tempi, come fai in studio.',
        prepara: daCapo,
        bersaglio: () => $('[data-vista="home"] [data-vai="expert"]'),
        fatto: () => vista('expert'),
      },
      avviso,
      {
        titolo: 'Accendi una corrente',
        testo:
          'Tocca CET per accenderla: lavora su pelle, muscoli e tessuti molli. Accanto ci sono RET per i tessuti più profondi, Hi-TENS contro il dolore e Hi-EMS per la contrazione muscolare.',
        bersaglio: () => $('.col--cet [data-attiva]'),
        fatto: () => !!$('.col--cet')?.classList.contains('col--attiva'),
      },
      {
        titolo: 'Regola la potenza',
        testo: 'Trascina il dito su e giù dentro la colonna: verso l’alto aumenti la potenza, verso il basso la diminuisci. Il numero mostra la percentuale.',
        bersaglio: () => $('.col--cet [data-potenza]'),
        valore: () => $('.col--cet [data-potenza]')?.getAttribute('aria-valuenow'),
      },
      {
        titolo: 'Scegli la modalità',
        testo:
          'Tocca qui per passare da Soft (superficiale) a Deep (profonda) a Dynamic (alterna le due). Sotto lo schermo, in “Profondità d’azione”, vedi quali tessuti raggiungi.',
        bersaglio: () => $('.col--cet [data-cicla="modo"]'),
        valore: () => $('.col--cet [data-cicla="modo"]')?.textContent,
      },
      {
        titolo: 'Il tempo della corrente',
        testo: 'Qui c’è la durata della CET. Toccala e usa − e + per allungarla o accorciarla. Il cerchio in basso mostra il tempo totale della seduta.',
        bersaglio: () => $('.col--cet [data-apri-tempo]'),
      },
      {
        titolo: 'Collega gli accessori',
        testo:
          'Qui scegli come colleghi la macchina al paziente. Per iniziare va bene “Manipolo + piastra”: il manipolo TX tratta, la piastra di ritorno chiude il circuito.',
        bersaglio: () => $('.configurazioni'),
      },
      {
        titolo: 'Posiziona il manipolo',
        testo: 'Trascina il manipolo TX sulla zona da trattare, per esempio la spalla o la schiena.',
        prepara: () => (trascinato = false),
        bersaglio: () => $('[data-corpo]'),
        fatto: () => trascinato,
      },
      avvia,
      risultato,
    ],
    academy: [
      {
        titolo: 'Modalità Academy',
        testo: 'Tocca ACADEMY: qui trovi programmi già pronti, scelti in base al tessuto o al disturbo da trattare.',
        prepara: daCapo,
        bersaglio: () => $('[data-vista="home"] [data-vai="academy"]'),
        fatto: () => vista('academy'),
      },
      {
        titolo: 'Filtra i programmi',
        testo: 'Tocca TISSUE e scegli il tessuto da trattare, per esempio i muscoli. Con CONDITION puoi filtrare anche per disturbo.',
        prepara: () => {
          if (!vista('academy')) return;
          if ($('[data-scheda-academy="guidata"]')?.getAttribute('aria-selected') !== 'true') clicca('[data-scheda-academy="guidata"]');
        },
        bersaglio: () => $('[data-apri-filtro="tessuto"]'),
        preferisci: 'sopra',
        fatto: () => !!$('[data-filtro-tessuto][aria-pressed="true"]'),
      },
      {
        titolo: 'Leggi la scheda',
        testo: 'Tocca la “i” accanto a un programma: vedi a cosa serve e quali correnti usa.',
        bersaglio: () => primoVisibile('[data-info-guidata]'),
        fatto: () => visibile($('[data-scheda-info]')),
      },
      {
        titolo: 'Avvia il programma',
        testo: 'Premi START: la BACK4 imposta da sola correnti, potenze e tempi del programma.',
        bersaglio: () => $('[data-info-avvia]'),
        fatto: () => vista('expert'),
      },
      avviso,
      {
        titolo: 'Il programma è pronto',
        testo: 'Ogni colonna è una corrente, già regolata dal programma. Se vuoi puoi cambiare potenza e tempi, come in Expert.',
        bersaglio: () => primoVisibile('.colonne'),
      },
      avvia,
      risultato,
    ],
  };

  // ——— elementi a schermo ———
  const velo = document.createElement('div');
  velo.className = 'guida-velo';
  const luce = document.createElement('div');
  luce.className = 'guida-luce';
  const vignetta = document.createElement('div');
  vignetta.className = 'guida-vignetta';
  vignetta.setAttribute('role', 'dialog');
  vignetta.setAttribute('aria-live', 'polite');
  vignetta.innerHTML = `
    <button type="button" class="guida-chiudi" data-guida-esci aria-label="Chiudi la guida">×</button>
    <p class="guida-conta" data-guida-conta></p>
    <p class="guida-titolo" data-guida-titolo></p>
    <p class="guida-testo" data-guida-testo></p>
    <p class="guida-tocca" data-guida-tocca>👆 Tocca tu: la guida va avanti da sola</p>
    <div class="guida-tasti">
      <button type="button" class="guida-indietro" data-guida-indietro>Indietro</button>
      <button type="button" class="guida-avanti" data-guida-avanti>Avanti</button>
    </div>
    <i class="guida-freccia" aria-hidden="true"></i>`;
  const q = (s: string) => vignetta.querySelector<HTMLElement>(s)!;

  let percorso: Percorso | undefined;
  let indice = 0;
  let completato = false;
  let ciclo = 0;
  let ultimoControllo = 0;
  let valoreIniziale: string | null | undefined;
  const azione = (p: Passo) => !!(p.fatto || p.valore);

  const passi = () => (percorso ? PERCORSI[percorso] : []);

  function mostraPasso(i: number, verso: 1 | -1 = 1) {
    const elenco = passi();
    while (i >= 0 && i < elenco.length && elenco[i].salta?.()) i += verso;
    if (i < 0) i = 0;
    if (i >= elenco.length) return fine();
    indice = i;
    completato = false;
    const p = elenco[i];
    p.prepara?.();
    valoreIniziale = p.valore?.();
    vignetta.classList.remove('guida-vignetta--fatto', 'guida-vignetta--finale');
    q('[data-guida-conta]').textContent = `${percorso === 'expert' ? 'Seduta manuale' : 'Programmi Academy'} · ${i + 1} di ${elenco.length}`;
    q('[data-guida-titolo]').textContent = p.titolo;
    q('[data-guida-testo]').textContent = p.testo;
    q('[data-guida-tocca]').hidden = !azione(p);
    q('[data-guida-indietro]').hidden = i === 0;
    const avanti = q('[data-guida-avanti]');
    const ultimo = i === elenco.length - 1;
    avanti.textContent = ultimo ? 'Fine' : azione(p) ? 'Salta' : 'Avanti';
    avanti.classList.toggle('guida-avanti--tenue', azione(p) && !ultimo);
    // l'elemento indicato deve stare nello schermo; sul telefono lo schermo della macchina va in alto,
    // così la vignetta ci sta sotto senza coprirlo
    setTimeout(() => {
      const b = p.bersaglio();
      if (!visibile(b)) return;
      const telefono = innerWidth < 760;
      const zona = (telefono && b.closest('[data-schermo]')) || b;
      const r = zona.getBoundingClientRect();
      if (telefono) {
        if (r.top < 84 || r.bottom + 300 > innerHeight) scrollBy({ top: r.top - 88, behavior: 'smooth' });
      } else if (r.top < 90 || r.bottom > innerHeight - 220) b.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function fine() {
    const altro: Percorso = percorso === 'expert' ? 'academy' : 'expert';
    vignetta.classList.add('guida-vignetta--finale');
    q('[data-guida-conta]').textContent = 'Guida completata';
    q('[data-guida-titolo]').textContent = 'Bravo, hai fatto la tua prima seduta!';
    q('[data-guida-testo]').textContent =
      altro === 'academy'
        ? 'Ora puoi continuare da solo, oppure scoprire i programmi pronti della modalità Academy.'
        : 'Ora puoi continuare da solo, oppure provare a impostare una seduta a mano in modalità Expert.';
    q('[data-guida-tocca]').hidden = true;
    q('[data-guida-indietro]').hidden = false;
    q('[data-guida-indietro]').textContent = 'Chiudi';
    q('[data-guida-avanti]').textContent = altro === 'academy' ? 'Prova Academy' : 'Prova Expert';
    q('[data-guida-avanti]').classList.remove('guida-avanti--tenue');
    indice = passi().length;
  }

  function posiziona() {
    const p = passi()[indice];
    const b = p?.bersaglio();
    const margine = 12;
    const larghezza = Math.min(340, innerWidth - 2 * margine);
    vignetta.style.setProperty('--guida-l', `${larghezza}px`);
    const alta = vignetta.offsetHeight;
    if (!visibile(b) || indice >= passi().length) {
      luce.hidden = true;
      velo.hidden = false;
      vignetta.classList.add('guida-vignetta--centro');
      vignetta.style.setProperty('--x', `${(innerWidth - larghezza) / 2}px`);
      vignetta.style.setProperty('--y', `${Math.max(margine, (innerHeight - alta) / 2)}px`);
      return;
    }
    vignetta.classList.remove('guida-vignetta--centro');
    velo.hidden = true;
    luce.hidden = false;
    const r = b.getBoundingClientRect();
    const bordo = 6;
    luce.style.setProperty('--x', `${r.left - bordo}px`);
    luce.style.setProperty('--y', `${r.top - bordo}px`);
    luce.style.setProperty('--l', `${r.width + 2 * bordo}px`);
    luce.style.setProperty('--a', `${r.height + 2 * bordo}px`);
    const stacco = bordo + 14;
    const centroX = r.left + r.width / 2;
    const centroY = r.top + r.height / 2;
    const limitaY = (y: number) => Math.min(Math.max(margine, y), innerHeight - alta - margine);
    const limitaX = (x: number) => Math.min(Math.max(margine, x), innerWidth - larghezza - margine);

    // 1) sui computer, per gli elementi dello schermo: di fianco, così non copre le colonne vicine
    const schermo = b.closest('[data-schermo]');
    if (schermo && innerWidth >= 760) {
      const destra = r.right + stacco;
      const sinistra = r.left - stacco - larghezza;
      const lato = destra + larghezza < innerWidth - margine ? 'destra' : sinistra > margine ? 'sinistra' : undefined;
      if (lato) {
        const y = limitaY(centroY - alta / 2);
        vignetta.dataset.lato = lato;
        vignetta.style.setProperty('--x', `${lato === 'destra' ? destra : sinistra}px`);
        vignetta.style.setProperty('--y', `${y}px`);
        vignetta.style.setProperty('--freccia', `${Math.min(Math.max(22, centroY - y), alta - 22)}px`);
        return;
      }
    }

    // 2) sopra o sotto; sul telefono, per gli elementi dello schermo, fuori dallo schermo intero
    const zona = schermo ? schermo.getBoundingClientRect() : r;
    const sotto = zona.bottom + stacco;
    const sopra = zona.top - stacco - alta;
    let y: number;
    let lato: 'sotto' | 'sopra' | 'dentro';
    const staSotto = sotto + alta < innerHeight - margine;
    const staSopra = sopra > margine;
    if (p?.preferisci === 'sopra' && staSopra) [y, lato] = [sopra, 'sopra'];
    else if (staSotto) [y, lato] = [sotto, 'sotto'];
    else if (staSopra) [y, lato] = [sopra, 'sopra'];
    else [y, lato] = [innerHeight - alta - margine, 'dentro'];
    const x = limitaX(centroX - larghezza / 2);
    vignetta.dataset.lato = lato;
    vignetta.style.setProperty('--x', `${x}px`);
    vignetta.style.setProperty('--y', `${y}px`);
    vignetta.style.setProperty('--freccia', `${Math.min(Math.max(22, centroX - x), larghezza - 22)}px`);
  }

  function anima(adesso: number) {
    if (!percorso) return;
    posiziona();
    const p = passi()[indice];
    if (p && azione(p) && !completato && adesso - ultimoControllo > 200) {
      ultimoControllo = adesso;
      if (p.fatto ? p.fatto() : p.valore!() !== valoreIniziale) {
        completato = true;
        vignetta.classList.add('guida-vignetta--fatto');
        q('[data-guida-tocca]').textContent = '✓ Fatto!';
        setTimeout(() => {
          q('[data-guida-tocca]').textContent = '👆 Tocca tu: la guida va avanti da sola';
          if (percorso && passi()[indice] === p) mostraPasso(indice + 1);
        }, 700);
      }
    }
    ciclo = requestAnimationFrame(anima);
  }

  function esci() {
    percorso = undefined;
    cancelAnimationFrame(ciclo);
    velo.remove();
    luce.remove();
    vignetta.remove();
    document.removeEventListener('keydown', tasto);
  }

  const tasto = (e: KeyboardEvent) => e.key === 'Escape' && esci();

  q('[data-guida-esci]').addEventListener('click', esci);
  q('[data-guida-indietro]').addEventListener('click', () => {
    if (indice >= passi().length) return esci();
    mostraPasso(indice - 1, -1);
  });
  q('[data-guida-avanti]').addEventListener('click', () => {
    if (indice >= passi().length) return avviaPercorso(percorso === 'expert' ? 'academy' : 'expert');
    mostraPasso(indice + 1);
  });

  function avviaPercorso(scelto: Percorso) {
    segnaGuidaVista();
    if (!percorso) {
      document.body.append(velo, luce, vignetta);
      document.addEventListener('keydown', tasto);
      ciclo = requestAnimationFrame(anima);
    }
    percorso = scelto;
    q('[data-guida-indietro]').textContent = 'Indietro';
    mostraPasso(0);
  }

  return { avvia: avviaPercorso, esci, attiva: () => !!percorso };
}
