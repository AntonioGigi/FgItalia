import { describe, expect, it } from 'vitest';
import { alterna, diTurno, settimana } from '../src/lib/rotazione';

describe('rotazione dei prodotti in evidenza', () => {
  it('cambia il lunedì, anche a cavallo d’anno', () => {
    expect(settimana('2026-12-28')).toBe(settimana('2027-01-03'));
    expect(settimana('2027-01-04')).toBe(settimana('2027-01-03') + 1);
  });
  it('in tre settimane passano tutti e 18, poi si ricomincia', () => {
    const giro = [0, 1, 2].flatMap((n) => diTurno(18, 6, 2900 + n));
    expect(new Set(giro).size).toBe(18);
    expect(diTurno(18, 6, 2903)).toEqual(diTurno(18, 6, 2900));
  });
  it('non ripete lo stesso prodotto e con pochi li mostra tutti', () => {
    expect(new Set(diTurno(7, 6, 3)).size).toBe(6);
    expect(diTurno(4, 6, 3)).toEqual([0, 1, 2, 3]);
    expect(diTurno(0, 6, 3)).toEqual([]);
  });
  it('alterna i tipi', () => {
    expect(alterna(['a1', 'a2', 'a3', 'b1', 'c1', 'c2'], (v) => v[0])).toEqual(['a1', 'b1', 'c1', 'a2', 'c2', 'a3']);
    expect(alterna([], String)).toEqual([]);
  });
});
