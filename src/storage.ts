import { AUDIENCES, type Audience } from './readability.ts';
import type { Versions } from './versions.ts';

export type Tab = 'outline' | 'rewrite';
export type OutlineLens = 'all' | 'topics' | 'subjects';

export interface Settings {
  open: boolean;
  tab: Tab;
  highlights: boolean;
  audience: Audience;
  /** Kinds of issues, and kinds of weakeners, that are not highlighted. */
  hidden: string[];
  stats: boolean;
  /** Outline reading lens: all sentences, opening topic sentences, or underlined grammatical subjects (McEnerney). */
  lens: OutlineLens;
  sidebarWidth: number;
}

export interface Disregarded {
  key: string;
  label: string;
}

const SETTINGS_KEY = 'draftwork.settings';
const projectId = () => /\/project\/(\w+)/.exec(location.pathname)?.[1] ?? '';
export const versionsKey = () => `draftwork.versions.${projectId()}`;
export const disregardedKey = () => `draftwork.disregarded.${projectId()}`;

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

export function readVersions(): Versions[] {
  const stored = read(versionsKey());
  if (!Array.isArray(stored)) return [];
  return stored.filter((v) => typeof v?.chosen === 'string' && Array.isArray(v.others) && v.others.every((o: unknown) => typeof o === 'string'));
}

/** False when the browser refused, for example because its storage is full. */
export function saveVersions(list: Versions[]): boolean {
  try {
    localStorage.setItem(versionsKey(), JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function readDisregarded(): Disregarded[] {
  const stored = read(disregardedKey());
  if (!Array.isArray(stored)) return [];
  return stored.filter((d) => typeof d?.key === 'string' && typeof d?.label === 'string');
}

export function saveDisregarded(list: Disregarded[]) {
  try {
    localStorage.setItem(disregardedKey(), JSON.stringify(list));
  } catch {
    // Best-effort browser storage.
  }
}

export function readSettings(): Settings {
  const raw = (read(SETTINGS_KEY) as (Partial<Settings> & { panelWidth?: number; outlineWidth?: number }) | null) ?? {};
  const settings: Settings = {
    open: false,
    tab: 'rewrite',
    highlights: true,
    audience: 'Academic',
    hidden: [],
    stats: false,
    lens: 'all',
    sidebarWidth: raw.sidebarWidth ?? raw.panelWidth ?? raw.outlineWidth ?? 310,
    ...raw,
  };
  if (!(settings.audience in AUDIENCES)) settings.audience = 'Academic';
  if (settings.tab !== 'outline' && settings.tab !== 'rewrite') settings.tab = 'rewrite';
  if (settings.lens !== 'all' && settings.lens !== 'topics' && settings.lens !== 'subjects') settings.lens = 'all';
  if (!Array.isArray(settings.hidden)) settings.hidden = [];
  return settings;
}

export function saveSettings(settings: Settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Only the panel's own switches: they start from the defaults next time.
  }
}
