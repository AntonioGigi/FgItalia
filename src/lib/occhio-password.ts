/** Aggiunge ai campi password il pulsante con l'occhio per leggere quello che si sta scrivendo */
const svg = (linee: string) =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${linee}</svg>`;
const OCCHIO = svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>');
const BARRATO = svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/>');

export function occhioPassword(dentro: ParentNode = document) {
  dentro.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach((campo) => {
    // il pulsante sta nell'etichetta del campo: senza questo il suo nome finirebbe in quello del campo
    const nome = campo.closest('label')?.textContent?.trim().replace(/\s+/g, ' ');
    if (nome) campo.setAttribute('aria-label', nome);
    const guscio = document.createElement('span');
    guscio.className = 'campo-password';
    const bottone = document.createElement('button');
    bottone.type = 'button';
    campo.replaceWith(guscio);
    guscio.append(campo, bottone);

    const mostra = (visibile: boolean) => {
      campo.type = visibile ? 'text' : 'password';
      bottone.innerHTML = visibile ? BARRATO : OCCHIO;
      bottone.setAttribute('aria-label', visibile ? 'Nascondi la password' : 'Mostra la password');
    };
    mostra(false);
    bottone.addEventListener('click', () => mostra(campo.type === 'password'));
    // all'invio torna nascosta, così il browser la riconosce e propone di salvarla
    campo.form?.addEventListener('submit', () => mostra(false), { capture: true });
  });
}
