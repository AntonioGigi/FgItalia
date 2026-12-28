import { describe, expect, it } from 'vitest';
import { candidati, daMostrare, oggiItaliano } from '../src/lib/articoli';

const date = ['2027-01-03', '2027-01-01', '2026-12-28', '2026-12-27', '2026-12-26'];

describe('articoli programmati', () => {
  it('mostra solo quelli già usciti', () => {
    expect(daMostrare(date, '2026-12-28')).toEqual([false, false, true, true, true]);
    expect(daMostrare(date, '2027-01-01')).toEqual([false, true, true, true, true]);
  });
  it('quando ne esce uno, il più vecchio lascia il posto', () => {
    expect(daMostrare(date, '2026-12-28', 2)).toEqual([false, false, true, true, false]);
    expect(daMostrare(date, '2027-01-03', 2)).toEqual([true, true, false, false, false]);
  });
  it('tiene i futuri e quanti ne servono di già usciti', () => {
    const a = date.map((d) => ({ data: { data: new Date(d) } }));
    expect(candidati(a, 2, '2026-12-28')).toHaveLength(4);
    expect(candidati(a, 3, '2027-02-01')).toHaveLength(3);
  });
  it('il giorno cambia a mezzanotte in Italia', () => {
    expect(oggiItaliano(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12-31');
    expect(oggiItaliano(new Date('2026-12-31T23:01:00Z'))).toBe('2027-01-01');
  });
});
