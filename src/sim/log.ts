import type { Voyage } from './types.ts';

const KEPT = 160;
export const withLog = (voyage: Voyage, text: string, why?: string): Voyage => ({
  ...voyage,
  log: [...voyage.log, { day: voyage.day, text, ...(why ? { why } : {}) }].slice(-KEPT),
});
