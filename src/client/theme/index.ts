import { classicTheme } from './classic.js';
import { FACE_UNITS, THEME_IDS, type Theme, type ThemeId } from './types.js';
import { woodenTheme } from './wooden.js';

export { FACE_UNITS, THEME_IDS };
export type { BoardExtents, SquareFace, Theme, ThemeId, TileMaterial } from './types.js';

/**
 * Every theme of the game. It is a `Record` over all the theme ids, so a theme that is added to
 * `THEME_IDS` but not here (or the other way round) does not compile.
 */
export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  wooden: woodenTheme,
  classic: classicTheme,
};

/** The theme used when nothing else is chosen. */
export const DEFAULT_THEME_ID: ThemeId = 'wooden';

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return THEME_IDS.some((id) => id === value);
}

/** A theme by id; an unknown or missing id gives the default theme. */
export function getTheme(id?: string | null): Theme {
  return THEMES[isThemeId(id) ? id : DEFAULT_THEME_ID];
}

/** The theme named in the page address (`?theme=classic`), for trying themes out. Otherwise the default. */
export function themeFromLocation(search: string): Theme {
  return getTheme(new URLSearchParams(search).get('theme'));
}
