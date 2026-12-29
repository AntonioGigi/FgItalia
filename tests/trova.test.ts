import { expect, it } from 'vitest';
import { classifica, motivi } from '../src/lib/trova';

const c = (id: string, sottocategoria: string, prezzo?: number, disponibile = true) => ({ id, sottocategoria, prezzo, disponibile });

it('propone le apparecchiature adatte, nel budget e ordinabili', () => {
  const tutte = [
    c('back4', 'Tecarterapia', 9000),
    c('back3', 'Tecarterapia', 4500),
    c('genesy', 'Elettroterapia', 900),
    c('laser', 'Laserterapia', 7000),
    c('magneto', 'Magnetoterapia', undefined),
    c('presso-finita', 'Pressoterapia', 1200, false),
  ];
  expect(classifica(tutte, ['muscoli'], 'qualsiasi').map((x) => x.id)).toEqual(['back3', 'genesy', 'back4']);
  expect(classifica(tutte, ['muscoli'], 'fino-5000').map((x) => x.id)).toEqual(['back3', 'genesy']);
  expect(classifica(tutte, ['ossa'], 'fino-1500').map((x) => x.id)).toEqual(['magneto']);
  expect(classifica(tutte, ['edemi'], 'qualsiasi').map((x) => x.id)).toEqual(['back3', 'magneto', 'back4']);
  expect(classifica(tutte, [], 'qualsiasi')).toEqual([]);
});

it('non propone per primo a uno studio un apparecchio per la casa', () => {
  const s2 = { ...c('s2', 'Elettroterapia', 195), domiciliare: true };
  const tutte = [s2, c('genesy', 'Elettroterapia', 900)];
  expect(classifica(tutte, ['rinforzo'], 'qualsiasi').map((x) => x.id)).toEqual(['genesy', 's2']);
  expect(classifica(tutte, ['rinforzo'], 'qualsiasi', 'casa').map((x) => x.id)).toEqual(['s2', 'genesy']);
  expect(motivi(s2, ['rinforzo'], 'fino-1500', 'casa')).toEqual([
    'Elettroterapia: si usa per rinforzo e rieducazione muscolare',
    'Rientra nel tuo budget',
    'È pensata per l’uso a casa',
  ]);
});

it('parte dalle macchine dentro la fascia di prezzo scelta', () => {
  const tutte = [c('piccolo', 'Laserterapia', 1200), c('medio', 'Laserterapia', 2400), c('grande', 'Laserterapia', 7000), c('richiesta', 'Tecarterapia')];
  expect(classifica(tutte, ['articolazioni'], 'fino-5000').map((x) => x.id)).toEqual(['medio', 'richiesta', 'piccolo']);
  expect(classifica(tutte, ['articolazioni'], 'oltre')[0].id).toBe('grande');
});
