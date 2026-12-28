import { CHARACTERS, type Character } from './types.js';
import type { Rng } from './rng.js';

export type CharacterChoice = Character | 'random';

/**
 * Resolves the setup screen: each side picks a character or "random".
 * The two characters are always different.
 */
export function assignCharacters(
  human: CharacterChoice,
  ai: CharacterChoice,
  rng: Rng,
): { human: Character; ai: Character } {
  if (human !== 'random' && human === ai) {
    throw new Error(`Both players cannot be ${human}.`);
  }

  const pick = (taken: readonly Character[]): Character => {
    const free = CHARACTERS.filter((c) => !taken.includes(c));
    const chosen = free[rng.int(0, free.length - 1)];
    if (!chosen) throw new Error('No free character left.');
    return chosen;
  };

  const humanFixed = human === 'random' ? null : human;
  const aiFixed = ai === 'random' ? null : ai;

  const humanCharacter = humanFixed ?? pick(aiFixed ? [aiFixed] : []);
  const aiCharacter = aiFixed ?? pick([humanCharacter]);
  return { human: humanCharacter, ai: aiCharacter };
}
