import type { Character } from '../rules/index.js';

/** Placeholder colors for the characters (real character art comes after the MVP). */
export const CHARACTER_COLORS: Record<Character, number> = {
  Lila: 0xe83e8c,
  Luna: 0x7c5cff,
  May: 0x2bb673,
  Jake: 0x2f80ed,
  Alex: 0xf2994a,
  Zoro: 0x0f766e,
};

export function cssColor(character: Character): string {
  return `#${CHARACTER_COLORS[character].toString(16).padStart(6, '0')}`;
}
