import { expect, it } from 'vitest';
import { classifica } from '../src/lib/trova';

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
  expect(classifica(tutte, ['muscoli'], 'qualsiasi').map((x) => x.id)).toEqual(['back3', 'back4', 'genesy', 'laser']);
  expect(classifica(tutte, ['muscoli'], 'fino-5000').map((x) => x.id)).toEqual(['back3', 'genesy']);
  expect(classifica(tutte, ['ossa'], 'fino-1500').map((x) => x.id)).toEqual(['magneto']);
  expect(classifica(tutte, ['edemi'], 'qualsiasi').map((x) => x.id)).toEqual(['back3', 'back4', 'magneto']);
  expect(classifica(tutte, [], 'qualsiasi')).toEqual([]);
});
