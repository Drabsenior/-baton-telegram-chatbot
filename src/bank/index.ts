import { CORE } from './core';
import { MODULES } from './modules';
import { BankQuestion, BusinessType } from './types';

export * from './types';
export { CORE } from './core';
export { MODULES } from './modules';

/** The questions a business of this type gets: the core set, adjusted by its module. */
export function questionsFor(type: BusinessType): BankQuestion[] {
  const mod = MODULES[type];
  const excluded = new Set(mod.excludes ?? []);
  const core = CORE.filter((c) => !excluded.has(c.id)).map((c) => {
    const more = mod.extend?.[c.id];
    return more ? { ...c, variants: [...c.variants, ...more] } : c;
  });
  return [...core, ...mod.questions];
}
