import type { EventCard } from '@brw/game-engine';
import { matchCardImageKey, normalizeCardName } from './cardMatch';

// Event scans live in src/assets/events/<deck>/, named after the event.
const files = import.meta.glob(['./assets/events/**/*.png', '!**/*-back.png'], { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export const EVENT_CARD_RATIO = 293 / 442;

const index = new Map<string, string>();
for (const [path, url] of Object.entries(files)) index.set(normalizeCardName(path.replace(/^.*\//, '').replace(/\.png$/i, '')), url);
const keys = [...index.keys()];
const cache = new Map<string, string | null>();

export function getEventImage(event: Pick<EventCard, 'name'>): { thumb: string; large: string } | undefined {
 let url = cache.get(event.name);
 if (url === undefined) {
  const key = matchCardImageKey(event.name, keys);
  url = key ? index.get(key) ?? null : null;
  cache.set(event.name, url);
 }
 return url ? { thumb: url, large: url } : undefined;
}
