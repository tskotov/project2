import {
  CHARACTERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  seatProblems,
  type Character,
  type GameSettings,
  type MapDef,
  type PlayerSetup,
  type Seat,
} from '../rules/index.js';
import type { RoomInfo } from '../protocol/index.js';
import { cssColor } from './characters.js';
import { headImageUrl } from './figures.js';
import { itemSettingsPanel } from './itemSettings.js';
import { summarizeMap } from './squareInfo.js';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, className?: string, onClick?: () => void): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

function modal(...children: HTMLElement[]): HTMLElement {
  const screen = el('div', 'screen modal');
  const box = el('div', 'screen-box');
  box.append(...children);
  screen.append(box);
  return screen;
}

/** Shown while connecting to the server, and when it cannot be reached. */
export function onlineStatusScreen(
  title: string,
  text: string,
  onBack: () => void,
  onRetry?: () => void,
  retryLabel = 'Try again',
): HTMLElement {
  const buttons = el('div', 'buttons');
  if (onRetry) buttons.append(button(retryLabel, 'primary', onRetry));
  buttons.append(button('Back', undefined, onBack));
  return modal(el('h1', undefined, title), el('p', 'subtitle', text), buttons);
}

export interface EntryOptions {
  readonly name: string;
  /** A room code to put in the box (from the page address). */
  readonly code: string;
  /** Something to tell the player (for example "There is no room ABCD."). */
  readonly message: string | null;
  readonly onCreate: (name: string) => void;
  readonly onJoin: (name: string, code: string) => void;
  readonly onBack: () => void;
}

/** The first online window: your name, and either start a game or join a friend's with its code. */
export function onlineEntryScreen(options: EntryOptions): HTMLElement {
  const name = el('input');
  name.type = 'text';
  name.maxLength = 20;
  name.value = options.name;
  name.placeholder = 'Your name';
  name.setAttribute('aria-label', 'Your name');
  name.setAttribute('autocomplete', 'nickname');

  const code = el('input', 'room-code');
  code.type = 'text';
  code.maxLength = 12;
  code.value = options.code;
  code.placeholder = 'CODE';
  code.setAttribute('aria-label', 'Room code');
  code.autocapitalize = 'characters';
  code.addEventListener('input', () => {
    code.value = code.value.toUpperCase();
    join.disabled = code.value.trim() === '';
  });

  const create = button('Create a game', 'primary', () => options.onCreate(name.value));
  const join = button('Join', undefined, () => options.onJoin(name.value, code.value));
  join.disabled = code.value.trim() === '';
  code.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !join.disabled) options.onJoin(name.value, code.value);
  });

  const joinRow = el('div', 'join-row');
  joinRow.append(code, join);
  const message = el('p', 'seat-problems', options.message ?? '');

  const screen = modal(
    el('h1', undefined, 'Play online'),
    el('p', 'subtitle', 'Play with friends on the game server.'),
    el('h2', undefined, 'Your name'),
    name,
    el('h2', undefined, 'Start a game'),
    create,
    el('h2', undefined, 'Or join a friend'),
    joinRow,
    message,
    button('Back', 'back', options.onBack),
  );
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') options.onBack();
  };
  screen.addEventListener('keydown', onKey);
  setTimeout(() => (options.code ? join : name).focus(), 0);
  return screen;
}

export interface LobbyOptions {
  readonly room: RoomInfo;
  readonly me: string;
  readonly maps: readonly MapDef[];
  /** The address friends open to join this room. */
  readonly shareUrl: string;
  readonly setMap: (mapId: string) => void;
  readonly setSettings: (settings: GameSettings) => void;
  readonly setSeat: (character: Character, seat: 'ai' | 'empty') => void;
  readonly sit: (character: Character) => void;
  readonly stand: () => void;
  readonly start: () => void;
  readonly leave: () => void;
}

/** The lobby of a room: who sits where, the map, and (for the host) the Start button. Drawn again whenever the room changes. */
export function lobbyScreen(options: LobbyOptions): HTMLElement {
  const { room, me, maps } = options;
  const isHost = room.hostId === me;
  const nameOf = (playerId: string): string => room.members.find((m) => m.playerId === playerId)?.name ?? '?';
  const mySeat = CHARACTERS.find((c) => {
    const seat = room.seats[c];
    return seat.kind === 'human' && seat.playerId === me;
  });

  // The code and the link to send to friends.
  const share = el('div', 'share');
  const link = el('input');
  link.type = 'text';
  link.readOnly = true;
  link.value = options.shareUrl;
  link.setAttribute('aria-label', 'Link to this game');
  link.addEventListener('focus', () => link.select());
  const copy = button('Copy link', undefined, () => {
    link.select();
    void navigator.clipboard?.writeText(options.shareUrl).then(
      () => {
        copy.textContent = 'Copied!';
        setTimeout(() => (copy.textContent = 'Copy link'), 1500);
      },
      () => undefined,
    );
  });
  share.append(link, copy);

  const rows = el('ul', 'seats');
  for (const character of CHARACTERS) {
    const seat = room.seats[character];
    const row = el('li', 'seat online-seat');
    const head = el('img', 'head');
    head.src = headImageUrl(character);
    head.alt = '';
    head.draggable = false;
    head.style.borderColor = cssColor(character);

    const who = el('span', 'seat-who');
    if (seat.kind === 'human') {
      const member = room.members.find((m) => m.playerId === seat.playerId);
      who.textContent = seat.playerId === me ? `${nameOf(seat.playerId)} (you)` : nameOf(seat.playerId);
      if (member && !member.connected) who.append(el('span', 'away', ' · away'));
    } else if (seat.kind === 'ai') {
      who.textContent = 'Computer';
      who.classList.add('muted');
    } else {
      who.textContent = 'Empty';
      who.classList.add('muted');
    }

    const actions = el('div', 'segmented');
    if (seat.kind === 'empty') {
      if (mySeat !== character) actions.append(button('Sit here', 'chip', () => options.sit(character)));
    } else if (seat.kind === 'human' && seat.playerId === me) {
      actions.append(button('Stand up', 'chip', options.stand));
    }
    if (isHost) {
      for (const kind of ['ai', 'empty'] as const) {
        const chip = button(kind === 'ai' ? 'Computer' : 'Empty', 'chip', () => options.setSeat(character, kind));
        chip.classList.toggle('selected', seat.kind === kind);
        chip.setAttribute('aria-pressed', String(seat.kind === kind));
        actions.append(chip);
      }
    }
    row.append(head, el('span', 'seat-name', character), who, actions);
    rows.append(row);
  }

  const kinds = Object.fromEntries(CHARACTERS.map((c): [Character, Seat] => [c, room.seats[c].kind])) as Record<Character, Seat>;
  const problems = seatProblems(kinds);
  const humans = CHARACTERS.filter((c) => room.seats[c].kind === 'human').length;
  const ais = CHARACTERS.filter((c) => room.seats[c].kind === 'ai').length;
  const summary = el('p', 'seat-summary', `${humans + ais} players: ${humans} human, ${ais} computer`);

  // The people in the room who have no seat only watch.
  const seated = new Set(CHARACTERS.flatMap((c) => (room.seats[c].kind === 'human' ? [(room.seats[c] as { playerId: string }).playerId] : [])));
  const people = el('p', 'people');
  people.append(
    'In the room: ',
    ...room.members.flatMap((m, i) => {
      const parts: (string | HTMLElement)[] = [];
      if (i > 0) parts.push(', ');
      const label = el('span', m.connected ? undefined : 'away', m.name);
      parts.push(label);
      const tags = [m.playerId === room.hostId ? 'host' : '', m.playerId === me ? 'you' : '', seated.has(m.playerId) ? '' : 'watching'].filter(Boolean);
      if (tags.length > 0) parts.push(el('span', 'muted', ` (${tags.join(', ')})`));
      return parts;
    }),
  );

  const mapChoices = el('div', 'chips');
  for (const map of maps) {
    const chip = button(map.name, 'chip', isHost ? () => options.setMap(map.id) : undefined);
    chip.classList.toggle('selected', map.id === room.mapId);
    chip.disabled = !isHost;
    mapChoices.append(chip);
  }
  const mapDetails = el('div', 'map-details');
  const chosen = maps.find((m) => m.id === room.mapId);
  if (chosen) {
    const info = summarizeMap(chosen);
    mapDetails.append(el('p', undefined, `${info.squares} squares · ${info.size}`));
    const features = el('ul', 'map-features');
    for (const feature of info.features) {
      const item = el('li', 'feature');
      item.title = feature.text;
      item.append(feature.name, el('b', undefined, ` ×${feature.count}`));
      features.append(item);
    }
    mapDetails.append(features);
  }

  const start = button(isHost ? 'Start game' : 'Waiting for the host to start…', 'primary', isHost ? options.start : undefined);
  start.disabled = !isHost || problems.length > 0;

  return modal(
    el('h1', undefined, `Game ${room.code}`),
    el('p', 'subtitle', `Send this link to your friends. ${MIN_PLAYERS} to ${MAX_PLAYERS} players; computer players can fill empty seats.`),
    share,
    el('h2', undefined, 'Players'),
    rows,
    summary,
    el('p', 'seat-problems', isHost ? problems.join(' ') : ''),
    people,
    el('h2', undefined, 'Map'),
    mapChoices,
    mapDetails,
    el('h2', undefined, 'Items'),
    itemSettingsPanel(room.settings, isHost, options.setSettings),
    start,
    button('Leave', 'back', options.leave),
  );
}

/** The end of an online game: the ranking. The host takes everybody back to the lobby. */
export function onlineResultScreen(
  ranking: readonly PlayerSetup[],
  names: Partial<Record<Character, string>>,
  isHost: boolean,
  onLobby: () => void,
  onLeave: () => void,
): HTMLElement {
  const label = (p: PlayerSetup): string => {
    const who = names[p.character];
    return p.kind === 'ai' ? `${p.character} (computer)` : who ? `${p.character} (${who})` : p.character;
  };
  const winner = ranking[0];
  const list = el('ol', 'ranking');
  for (const player of ranking) {
    const item = el('li');
    const dot = el('span', 'dot');
    dot.style.background = cssColor(player.character);
    item.append(dot, el('span', undefined, label(player)));
    list.append(item);
  }
  const buttons = el('div', 'buttons');
  if (isHost) buttons.append(button('Back to the lobby', 'primary', onLobby));
  buttons.append(button('Leave', undefined, onLeave));
  const waiting = isHost ? null : el('p', 'subtitle', 'Waiting for the host to go back to the lobby…');
  return modal(el('h1', undefined, winner ? `${label(winner)} wins! 🎉` : 'Game over'), list, ...(waiting ? [waiting] : []), buttons);
}
