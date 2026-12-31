import { expect, test } from 'vitest';
import { frame, manaOrder } from '../src/ui/magic';

test('Farben stehen in der gedruckten Reihenfolge', () => {
  const printed = ['W', 'WU', 'UB', 'BR', 'RG', 'GW', 'WB', 'UR', 'BG', 'RW', 'GU',
    'GWU', 'WUB', 'UBR', 'BRG', 'RGW', 'WBG', 'URW', 'BGU', 'RWB', 'GUR', 'GWUB', 'WUBR', 'WUBRG'];
  for (const p of printed) expect(manaOrder([...p].sort().join(''))).toBe(p);
  expect(manaOrder('')).toBe('');
  expect(manaOrder('BGG')).toBe('BG');
});

test('jeder Rahmen hat Farben, auch farblos', () => {
  for (const c of ['C', 'R', 'BG', 'WUBRG']) for (const v of Object.values(frame(c))) expect(v).toMatch(/^#|^linear-gradient\(/);
});
