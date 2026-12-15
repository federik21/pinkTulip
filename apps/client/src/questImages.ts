const images = import.meta.glob('./assets/quest/*/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const slug = (value: string): string => value.toLowerCase().replace(/[^a-z]/g, '');
// Some scan filenames are misspelled; map the quest name slug to the filename slug.
const ALIASES: Record<string, string> = { acquirewealth: 'aquirewealth', magicstream: 'magicsteam' };
const index = new Map(Object.entries(images).map(([path, url]) => [slug(path.replace(/^.*\//, '').replace(/\.png$/i, '')), url]));

export function getQuestImage(name: string): string | undefined {
 const key = slug(name);
 return index.get(ALIASES[key] ?? key);
}
