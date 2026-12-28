/**
 * Disposizione di "Prodotti e contenuti" come il resto del pannello:
 * elenco a righe con foto, prezzo e stato; campi divisi in riquadri; riepilogo a destra.
 * Decap (React) resta padrone della pagina: qui si aggiungono solo attributi, che tema.css trasforma in grafica.
 */
(() => {
  const euro = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' }).format(n);
  const STATI = { disponibile: 'Disponibile', su_ordinazione: 'Su ordinazione', esaurito: 'Esaurito' };

  /* ——— campi in riquadri: [titolo, { campo: larghezza su 12 }] ———
     L'ordine è quello di config.yml. */
  const RIQUADRI = {
    prodotti: [
      ['Informazioni', { titolo: 12, categoria: 6, sottocategoria: 6, marca: 6, codice: 6, descrizione_breve: 12 }],
      ['Prezzo e disponibilità', { prezzo: 6, disponibilita: 6, varianti: 12, nome_varianti: 12 }],
      ['Foto', { immagini: 12 }],
      ['Descrizione e specifiche', { body: 12, specifiche: 12 }],
      ['Documenti', { scheda_pdf: 12, documenti: 12 }],
      ['Sul sito', { pubblicato: 6, in_evidenza: 6, consumabile: 6, manutenzione_mesi: 6, simulatore: 12, consigliati: 12 }],
    ],
    novita: [
      ['Novità', { titolo: 12, data: 12, immagine: 12, riassunto: 12 }],
      ['Testo', { pubblicato: 12, body: 12 }],
    ],
    approfondimenti: [
      ['Articolo', { titolo: 12, data: 12, argomento: 12, immagine: 12, credito_foto: 12, riassunto: 12, autore: 12 }],
      ['Testo', { body: 12 }],
      ['Collegamenti', { prodotti: 12, fonti: 12, pubblicato: 12 }],
    ],
    promozioni: [
      ['Promozione', { titolo: 12, sconto: 6, applica_a: 6, categorie: 12, prodotti: 12 }],
      ['Periodo', { dal: 12, al: 12 }],
      ['Sul sito', { banner: 6, avvisa_iscritti: 6, pubblicato: 12, body: 12 }],
    ],
    corsi: [
      ['Corso', { titolo: 12, data: 12, orario: 6, luogo: 6, docente: 6, prezzo: 6, immagine: 12, riassunto: 12 }],
      ['Sul sito', { avvisa_iscritti: 6, pubblicato: 6, body: 12 }],
    ],
    categorie: [['Categoria', { titolo: 12, descrizione: 12, icona: 12, immagine: 12, ordine: 12 }]],
    marchi: [['Marchio', { nome: 12, logo: 12, sito: 12 }]],
    // un file per voce: i nomi dei campi sono tutti diversi, quindi basta un elenco solo
    impostazioni: [
      ['Avviso', { avviso_attivo: 6, avviso_tipo: 6, avviso_testo: 12 }],
      ['Quando e dove porta', { avviso_dal: 12, avviso_al: 12, avviso_link: 6, avviso_link_testo: 6 }],
      ['Contatti', { indirizzo: 12, cap: 6, citta: 6, provincia: 6, telefono: 6, whatsapp: 6, email: 6, orari: 12 }],
      ['Social', { instagram: 6, facebook: 6, tiktok: 6, youtube: 6, linkedin: 12 }],
      ['Home', { hero_titolo: 12, hero_testo: 12 }],
      ['Chi siamo', { titolo: 12, introduzione: 12, storia: 12, foto: 12 }],
      ['Corsi', { formazione_titolo: 12, formazione_testo: 12, formazione_foto: 12 }],
      ['Come lavoriamo', { valori: 12 }],
      ['Domande frequenti', { domande: 12 }],
      ['Negozio', { negozio_attivo: 12, spedizione_costo: 6, spedizione_gratis_da: 6, accesso_google: 12 }],
      ['Azienda', { ragione_sociale: 12, nome_breve: 6, slogan: 6, logo: 12, logo_scuro: 12, anno_fondazione: 6, piva: 6 }],
    ],
  };

  const metti = (el, nome, valore) => {
    if (valore === undefined || valore === '') el.removeAttribute(nome);
    else if (el.getAttribute(nome) !== valore) el.setAttribute(nome, valore);
  };

  function disponiCampi() {
    const riquadri = RIQUADRI[location.hash.match(/^#\/collections\/([\w-]+)/)?.[1]];
    const pannello = document.querySelector('[class*="-ControlPaneContainer"]:not([class*="-PreviewPaneContainer"])');
    if (!riquadri || !pannello) return;
    const posti = {};
    for (const [titolo, campi] of riquadri) Object.entries(campi).forEach(([campo, largo]) => (posti[campo] = { titolo, largo }));

    const celle = [...pannello.children].filter((c) => /-ControlContainer/.test(c.className));
    let colonna = 0;
    let riga = 0;
    celle.forEach((cella, i) => {
      const campo = (c) => c?.querySelector('label[for]')?.htmlFor.replace(/-field-\d+$/, '');
      const qui = posti[campo(cella)] ?? { titolo: 'Altro', largo: 12 };
      const titoloDi = (c) => c && (posti[campo(c)]?.titolo ?? 'Altro');
      const primo = titoloDi(celle[i - 1]) !== qui.titolo;
      if (primo) colonna = 0;
      if (primo) riga = 0;
      else if (colonna === 0) riga++;
      metti(cella, 'data-prima', riga === 0 ? 'si' : undefined);
      metti(cella, 'data-largo', String(qui.largo));
      metti(cella, 'data-riquadro', primo ? qui.titolo : undefined);
      metti(cella, 'data-sinistra', colonna === 0 ? 'si' : undefined);
      colonna = (colonna + qui.largo) % 12;
      metti(cella, 'data-destra', colonna === 0 ? 'si' : undefined);
      // la riga finale può avere due campi affiancati: entrambi chiudono il riquadro
      const seguente = celle[i + 1];
      const chiude = titoloDi(seguente) !== qui.titolo || (colonna !== 0 && titoloDi(celle[i + 2]) !== qui.titolo);
      metti(cella, 'data-ultimo', chiude ? 'si' : undefined);
    });
  }

  /* ——— elenco dei prodotti: il riassunto di config.yml diventa colonne ——— */
  function disponiElenco() {
    for (const titolo of document.querySelectorAll('[class*="-ListCardTitle"]')) {
      const testo = titolo.firstChild?.nodeType === Node.TEXT_NODE ? [...titolo.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data).join('') : '';
      const riga = titolo.closest('a');
      const scheda = riga.parentElement;
      const parti = testo.split(' ‖ ');
      if (parti.length < 8) {
        if (riga.dataset.nome) for (const el of [riga, scheda, titolo]) for (const a of ['data-nome', 'data-sotto', 'data-prezzo', 'data-stato', 'data-tinta', 'data-testo', 'aria-label']) el.removeAttribute(a);
        continue;
      }
      if (riga.dataset.testo === testo) continue;
      riga.dataset.testo = testo;
      const [nome, codice, sottocategoria, prezzo, varianti, disponibilita, pubblicato, foto] = parti.map((p) => p.trim());
      const prezziVarianti = [...varianti.matchAll(/"prezzo": ([\d.]+)/g)].map((m) => Number(m[1])).filter(Boolean);
      const importo = prezziVarianti.length ? `da ${euro(Math.min(...prezziVarianti))}` : Number(prezzo) > 0 ? euro(Number(prezzo)) : 'Su richiesta';
      const nascosto = pubblicato === 'false';
      const stato = nascosto ? 'Nascosto' : (STATI[disponibilita] ?? STATI.disponibile);
      const sotto = [codice, sottocategoria].filter(Boolean).join(' · ');
      metti(riga, 'data-nome', nome);
      metti(riga, 'data-prezzo', importo);
      metti(scheda, 'data-stato', stato);
      metti(scheda, 'data-tinta', nascosto ? 'grigio' : { su_ordinazione: 'ambra', esaurito: 'rosso' }[disponibilita] || 'verde');
      metti(riga, 'aria-label', [nome, sotto, importo, stato].filter(Boolean).join(', '));
      metti(titolo, 'data-nome', nome);
      metti(titolo, 'data-sotto', sotto || ' ');
      const file = foto.match(/\/uploads\/[^"\s\]]+/)?.[0];
      if (file) riga.style.setProperty('--foto', `url("${encodeURI(file)}")`);
      else riga.style.removeProperty('--foto');
    }
  }

  let inAttesa = false;
  const aggiorna = () => {
    inAttesa = false;
    disponiElenco();
    disponiCampi();
  };
  new MutationObserver(() => {
    if (inAttesa) return;
    inAttesa = true;
    requestAnimationFrame(aggiorna);
  }).observe(document.getElementById('nc-root'), { childList: true, subtree: true, characterData: true });

  /* ——— riepilogo a destra ——— */
  const { h, createClass } = window;
  const lista = (v) => v?.toJS?.() ?? v ?? [];
  const leggibile = (slug) => slug && slug[0].toUpperCase() + slug.slice(1).replaceAll('-', ' ');
  const riga = (nome, valore) => valore && h('div', { className: 'riga', key: nome }, h('dt', {}, nome), h('dd', {}, valore));
  const data = (v) => {
    const d = v && new Date(v);
    return d && !isNaN(d) ? d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  };

  const Prodotto = createClass({
    /** nome della categoria o del marchio scelto (Decap lo conosce dopo aver caricato l'elenco) */
    collegato(campo, raccolta, nome) {
      const slug = this.props.entry.getIn(['data', campo]);
      return slug && (this.props.fieldsMetaData?.getIn([campo, raccolta, slug, nome]) ?? leggibile(slug));
    },
    render() {
      const { entry, getAsset, widgetFor } = this.props;
      const v = (campo) => entry.getIn(['data', campo]);
      const foto = lista(v('immagini')).filter(Boolean);
      const varianti = lista(v('varianti')).filter((x) => x?.nome || x?.prezzo);
      const specifiche = lista(v('specifiche')).filter((x) => x?.nome || x?.valore);
      const prezzi = varianti.map((x) => Number(x.prezzo)).filter(Boolean);
      const prezzo = prezzi.length ? Math.min(...prezzi) : Number(v('prezzo'));
      const stato = STATI[v('disponibilita')] ? v('disponibilita') : 'disponibile';
      const etichette = [this.collegato('categoria', 'categorie', 'titolo'), v('sottocategoria'), this.collegato('marca', 'marchi', 'nome')].filter(Boolean);
      const documenti = [v('scheda_pdf') && 'Scheda tecnica', ...lista(v('documenti')).map((d) => d?.titolo)].filter(Boolean);
      return h('main', { className: 'riquadro' },
        h('p', { className: 'sopra' }, 'Come apparirà il prodotto'),
        foto.length
          ? h('div', { className: 'foto' }, h('img', { src: getAsset(foto[0]).toString(), alt: '' }))
          : h('div', { className: 'foto foto--vuota' }, 'Nessuna foto'),
        foto.length > 1 && h('div', { className: 'miniature' }, foto.slice(1).map((f, i) => h('img', { key: i, src: getAsset(f).toString(), alt: '' }))),
        etichette.length > 0 && h('p', { className: 'etichette' }, etichette.map((e, i) => h('span', { key: i }, e))),
        h('h1', {}, v('titolo') || 'Senza nome'),
        v('codice') && h('p', { className: 'codice' }, `Codice: ${v('codice')}`),
        v('descrizione_breve') && h('p', {}, v('descrizione_breve')),
        h('p', { className: 'stati' },
          h('span', { className: `stato stato--${stato}` }, STATI[stato]),
          v('pubblicato') === false && h('span', { className: 'stato stato--nascosto' }, 'Nascosto sul sito'),
          v('in_evidenza') && h('span', { className: 'stato' }, 'In evidenza nella home')),
        varianti.length > 0 && h('dl', {}, varianti.map((x, i) => h('div', { className: 'riga', key: i }, h('dt', {}, x.nome), h('dd', {}, x.prezzo ? euro(x.prezzo) : '—')))),
        h('p', { className: 'prezzo' },
          h('span', {}, prezzi.length > 1 ? 'Prezzo da' : 'Prezzo'),
          h('strong', {}, prezzo > 0 ? euro(prezzo) : 'Su richiesta'),
          prezzo > 0 && h('small', {}, '+ IVA')),
        specifiche.length > 0 && h('section', {}, h('h2', {}, 'Specifiche tecniche'), h('dl', {}, specifiche.map((x, i) => h('div', { className: 'riga', key: i }, h('dt', {}, x.nome), h('dd', {}, x.valore))))),
        v('body') && h('section', { className: 'testo' }, h('h2', {}, 'Descrizione'), widgetFor('body')),
        documenti.length > 0 && h('section', {}, h('h2', {}, 'Documenti'), h('ul', {}, documenti.map((d, i) => h('li', { key: i }, d)))));
    },
  });

  /** novità, corsi, promozioni, categorie e marchi */
  const Contenuto = createClass({
    render() {
      const { entry, getAsset, widgetFor } = this.props;
      const v = (campo) => entry.getIn(['data', campo]);
      const immagine = v('immagine') || v('logo');
      const periodo = v('dal') && [`dal ${data(v('dal'))}`, v('al') && `al ${data(v('al'))}`].filter(Boolean).join(' ');
      return h('main', { className: 'riquadro' },
        h('p', { className: 'sopra' }, 'Come apparirà'),
        immagine && h('div', { className: 'foto' }, h('img', { src: getAsset(immagine).toString(), alt: '' })),
        h('h1', {}, v('titolo') || v('nome') || 'Senza titolo'),
        (v('riassunto') || v('descrizione')) && h('p', {}, v('riassunto') || v('descrizione')),
        v('pubblicato') === false && h('p', { className: 'stati' }, h('span', { className: 'stato stato--nascosto' }, 'Nascosto sul sito')),
        h('dl', {},
          riga('Data', data(v('data'))), riga('Orario', v('orario')), riga('Luogo', v('luogo')), riga('Docente', v('docente')),
          riga('Sconto', v('sconto') && `${v('sconto')}%`), riga('Periodo', periodo), riga('Quota', Number(v('prezzo')) > 0 && euro(v('prezzo'))), riga('Sito', v('sito'))),
        v('body') && h('section', { className: 'testo' }, widgetFor('body')));
    },
  });

  CMS.registerPreviewTemplate('prodotti', Prodotto);
  for (const raccolta of ['novita', 'approfondimenti', 'promozioni', 'corsi', 'categorie', 'marchi']) CMS.registerPreviewTemplate(raccolta, Contenuto);
})();
