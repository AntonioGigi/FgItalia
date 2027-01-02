---
name: modelli-3d
description: Metodo di lavoro per "Progetta il tuo studio" - lettura delle piantine, stanze in 3D e modelli Blender delle apparecchiature. Da usare prima di toccare src/lib/leggi-pianta.ts, piano*.ts, studio3d.ts o scripts/modelli.
---

# Piantine e modelli 3D: misurare, guardare, correggere

Non correggere mai guardando un solo disegno: una modifica che ne aggiusta uno spesso ne rompe altri.

## Lettura delle piantine (`src/lib/leggi-pianta.ts`)

1. Prima di cambiare: `node scripts/banco-piante.mjs 45`. Voti per stile e foglio con i casi peggiori (foto · vera · letta).
2. Guarda il foglio, trova la causa comune a più errori, correggi quella e non il singolo caso.
3. Ripeti. Tieni la modifica solo se il totale sale e nessuno stile scende.
4. Alla fine prova piante mai viste: `node scripts/banco-piante.mjs 60 <numero nuovo>`. È questo il voto da riferire.
5. Una pianta vera che non riesce insegna più di tutte: se ha un modo di disegnare nuovo, aggiungi lo stile a `tests/piante-finte.ts`.
   Le piante vere dei clienti non vanno mai nel progetto: il deposito è pubblico.

Come funziona: la pianta si legge in più modi (muri pieni, doppia linea, linea marcata, a mano) e `sensata()` tiene la lettura
con più senso. Per uno stile nuovo si aggiunge una lettura, non eccezioni a quelle che ci sono.

Riferimento, 60 piante mai viste (da = 100): stanze 0,94 · aperture 0,96 · angoli 1,00 · perfette 29.

## Modelli delle apparecchiature (`scripts/modelli/apparecchiature.py`)

- Blender genera `public/modelli/<id>.glb`: dritti, appoggiati a terra, in metri veri, ognuno sotto 750 KB.
- Prima e dopo ogni modifica: `node scripts/confronta-modelli.mjs <cartella> [id ...]` mette ogni modello accanto alla foto
  dalla stessa angolazione, con la luce del sito, e dà un voto. Guarda i fogli: il voto serve a vedere i peggioramenti,
  non a dire se è bello (foto di fronte, cavi e accessori lo abbassano). Riferimento: media 0,623 su 63 modelli.
- Prima di modellare cerca foto migliori del ritaglio: le schede PDF in `public/uploads/schede` hanno spesso fronte, fianco e
  dettagli in grande (così sono nati BACK 3 e BACK 4). Il voto può restare quasi fermo anche con un modello molto migliore.
- Giudica i colori due volte: accanto alla foto e dentro la stanza, dove il sole schiarisce i metalli chiari.
- `compatta()` alleggerisce il file da sola; tieni ogni modello intorno ai 750 KB.
- Errori tipici: colori troppo chiari (la foto ha già la sua luce, vedi `LUCE_FOTO`) e pezzi aggiunti che nella foto non ci sono.

## Prima di consegnare

Prova il percorso intero nel browser (foto, angoli, stanze, 3D), anche a misura di telefono, e guarda le schermate.
