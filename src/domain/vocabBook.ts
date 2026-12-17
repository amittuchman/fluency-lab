/**
 * Vocabulary flashcards (Quizlet-style): chapters of English ↔ Hebrew pairs, practiced in rounds.
 * Separate from the spaced-repetition items: no scheduling, no levels.
 */

export interface VocabEntry {
  id: string
  en: string
  he: string
}

export interface VocabChapter {
  id: string
  name: string
  createdAt: number
  entries: VocabEntry[]
}

export interface VocabBook {
  chapters: VocabChapter[]
}

/** `he-en`: see the Hebrew, recall the English. `en-he`: the other way round. */
export type Direction = 'he-en' | 'en-he'
export const DIRECTIONS: Direction[] = ['he-en', 'en-he']
export const DIRECTION_LABELS: Record<Direction, string> = { 'he-en': 'Hebrew → English', 'en-he': 'English → Hebrew' }

export const EMPTY_BOOK: VocabBook = { chapters: [] }

/** The side shown first and the side shown after the flip. */
export function sides(entry: VocabEntry, direction: Direction): { front: string; back: string; frontIsHebrew: boolean } {
  return direction === 'he-en' ? { front: entry.he, back: entry.en, frontIsHebrew: true } : { front: entry.en, back: entry.he, frontIsHebrew: false }
}

/**
 * One practice of a chapter in one direction.
 * Round 1 is every card; each next round is only the cards marked "didn't know" in the round before.
 * A card marked "knew it" is out for this practice. It ends when a whole round is known.
 */
export interface Run {
  round: number
  /** Entry ids of this round, in order. */
  cards: string[]
  /** Position in `cards` of the card being shown. */
  index: number
  /** Cards marked "didn't know" so far in this round: they make the next round. */
  missed: string[]
  done: boolean
}

/** A new practice of all the entries of a chapter. */
export function startRun(chapter: Pick<VocabChapter, 'entries'>): Run {
  return { round: 1, cards: chapter.entries.map((e) => e.id), index: 0, missed: [], done: chapter.entries.length === 0 }
}

/** Mark the card being shown; moves on, opens the next round when this one ends, finishes when nothing is missed. */
export function markCard(run: Run, knew: boolean): Run {
  if (run.done) return run
  const id = run.cards[run.index]
  if (id === undefined) return finishRound(run)
  const missed = knew ? run.missed : [...run.missed, id]
  return finishRound({ ...run, missed, index: run.index + 1 })
}

function finishRound(run: Run): Run {
  if (run.index < run.cards.length) return run
  if (run.missed.length === 0) return { ...run, done: true }
  return { round: run.round + 1, cards: run.missed, index: 0, missed: [], done: false }
}

/** Cards in this round, and the 1-based number of the one being shown ("Round 2, card 3 of 7"). */
export function position(run: Run): { round: number; card: number; of: number } {
  return { round: run.round, card: Math.min(run.index + 1, run.cards.length), of: run.cards.length }
}

/** A practice someone stopped in the middle (not finished, and past its very first card). */
export function isOpen(run: Run | undefined): run is Run {
  return !!run && !run.done && !(run.round === 1 && run.index === 0)
}

/**
 * Bring a saved practice in line with the chapter as it is now: words deleted since are dropped from the
 * rounds (the position stays on the same card); edited words show their new text (ids are kept).
 * Words added since are not part of a practice that already started.
 */
export function reconcileRun(run: Run, chapter: Pick<VocabChapter, 'entries'>): Run {
  const alive = new Set(chapter.entries.map((e) => e.id))
  const before = run.cards.slice(0, run.index).filter((id) => alive.has(id)).length
  const next: Run = { ...run, cards: run.cards.filter((id) => alive.has(id)), missed: run.missed.filter((id) => alive.has(id)), index: before }
  return run.done ? run : finishRound(next)
}

/** Progress is kept per chapter and per direction. */
export function progressKey(chapterId: string, direction: Direction): string {
  return `${chapterId}|${direction}`
}

export type VocabProgress = Record<string, Run>

/** Clean a pair typed by hand; null when either side is empty. */
export function cleanPair(en: string, he: string): { en: string; he: string } | null {
  const e = en.trim().replace(/\s+/g, ' ')
  const h = he.trim().replace(/\s+/g, ' ')
  return e && h ? { en: e, he: h } : null
}
