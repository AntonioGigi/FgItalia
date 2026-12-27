# Stile di FGItalia

Scheda da seguire per ogni pagina nuova. I valori veri stanno in `src/styles/global.css` (sito) e `src/styles/pannello.css` (pannello).

## Colori
- **Blu notte** `#0f2138`: titoli, fondi scuri, piede. Sempre a tinta piena: niente aloni o macchie di luce.
- **Oro** `#e0a030`: solo l'azione principale, la voce scelta e le linee che separano. Testo sopra l'oro: blu notte.
- **Blu** `#2f5d8f`: link. **Grigi**: testo secondario mai più chiaro di `--grigio-500`.
- **Verde** `--whatsapp`: solo WhatsApp.
- Contrasto minimo del testo 4,5:1.

## Testo
- Plus Jakarta Sans. Mai sotto i 12 px.
- Un titolo si presenta da solo: niente scritta piccola sopra che lo ripete. Fa eccezione un dato vero (data, "Ordine").
- Frasi corte, si dà del tu, niente parole tecniche dove ne basta una comune.

## Forme
- Pulsanti a pillola, uno solo dorato per blocco. Angoli: 24, 18, 14, 12, 10 px.
- Ombre neutre e leggere; niente bagliori colorati.
- Niente icona nel quadratino sopra ogni titolo. Per vantaggi e valori: linea dorata, titolo, testo.
- Le icone servono dove aiutano a riconoscere un'azione (carrello, cerca, telefono).

## Foto
- Prima le foto vere: showroom, corsi, apparecchiature in uso (`public/uploads/foto`). Niente foto finte o da archivio.
- Testo sopra una foto: sempre con il velo blu notte sotto.

## Movimento
- Breve e con uno scopo (0,15–0,25 s). Si spegne con `prefers-reduced-motion`.
