import { expect, it } from 'vitest';
import { consigliatiPer } from '../src/lib/consigliati';

const p = (id: string, sottocategoria: string, extra: Record<string, unknown> = {}) =>
  ({ id, data: { sottocategoria, disponibilita: 'disponibile', in_evidenza: false, consigliati: [], ...extra } }) as any;

it('propone i consumabili giusti, oppure quelli scelti nel pannello', () => {
  const tecar = p('back4', 'Tecarterapia');
  const tutti = [
    tecar,
    p('crema-a', 'Creme conduttrici'),
    p('crema-finita', 'Creme conduttrici', { disponibilita: 'esaurito' }),
    p('lenzuolino', 'Monouso'),
    p('elettrodi', 'Elettrodi'),
  ];
  expect(consigliatiPer(tecar, tutti).map((x) => x.id)).toEqual(['crema-a', 'lenzuolino']);
  expect(consigliatiPer(p('globus', 'Elettroterapia'), tutti).map((x) => x.id)).toEqual(['elettrodi', 'lenzuolino']);
  const scelto = p('back4', 'Tecarterapia', { consigliati: [{ id: 'elettrodi' }] });
  expect(consigliatiPer(scelto, tutti).map((x) => x.id)).toEqual(['elettrodi']);
  expect(consigliatiPer(p('palla', 'Attrezzi'), tutti)).toEqual([]);
});
