import { htmlToText } from './richtext'
import type { Note } from '../db/types'

// The World notes board (T-124): the example starters, tag matching, tag colors
// and the search and tag filter.

/** The starting points offered on the World notes page. `tags` lists the tag an
 *  example note gets, followed by other spellings that count as the same tag.
 *  "Plot hook" is what the plot hook generator already uses. */
export const NOTE_EXAMPLES: { title: string; hint: string; tags: string[]; hue: number }[] = [
  { title: 'History', hint: 'What happened before the story', tags: ['History'], hue: 32 },
  { title: 'Gods', hint: 'Who people pray to', tags: ['Gods'], hue: 268 },
  { title: 'Factions', hint: 'Who wants what', tags: ['Factions'], hue: 205 },
  { title: 'Legends', hint: 'What people say', tags: ['Legends'], hue: 158 },
  { title: 'House rules', hint: 'How your table plays', tags: ['House rules'], hue: 95 },
  { title: 'Plot hooks', hint: 'What could happen next', tags: ['Plot hook', 'Plot hooks'], hue: 345 },
]

const key = (tag: string) => tag.trim().toLowerCase()

/** The tag to give an example note: the campaign's own spelling when it already
 *  has this tag, so no second one appears that differs only in case. */
export function exampleTag(existing: string[], spellings: string[]): string {
  for (const wanted of spellings) {
    const found = existing.find((t) => key(t) === key(wanted))
    if (found) return found
  }
  return spellings[0]
}

/** A tag as it is shown: without a leading `#`. Only for display; the stored value,
 *  filtering and links keep the tag exactly as saved. */
export const tagText = (tag: string) => tag.replace(/^\s*#+\s*/, '') || tag

/** A steady color per tag: fixed for the examples, derived from the name otherwise. */
export function tagHue(tag: string): number {
  const k = key(tagText(tag))
  const example = NOTE_EXAMPLES.find((e) => e.tags.some((t) => key(t) === k))
  if (example) return example.hue
  let h = 0
  for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) % 360
  return h
}

/** The distinct tags on these notes, one per spelling regardless of case. */
export function boardTags(notes: Note[]): string[] {
  const seen = new Map<string, string>()
  for (const n of notes) for (const t of n.tags ?? []) if (!seen.has(key(t))) seen.set(key(t), t)
  return [...seen.values()].sort((a, b) => a.localeCompare(b))
}

/** Notes that carry `tag` (when set) and match `query` in their title, tags or text. */
export function filterNotes(notes: Note[], query: string, tag: string | null): Note[] {
  const q = key(query)
  return notes.filter((n) => {
    if (tag && !(n.tags ?? []).some((t) => key(t) === key(tag))) return false
    if (!q) return true
    return [n.title, ...(n.tags ?? []), htmlToText(n.body)].some((s) => s.toLowerCase().includes(q))
  })
}
