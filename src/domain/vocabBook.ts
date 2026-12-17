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

// ---------------- bulk import ----------------

/** A pair from a pasted list, with the line it came from (1-based, counting blank lines). */
export interface BulkPair {
  line: number
  en: string
  he: string
}

/**
 * The separator is a dash with a space on each side, so "self-confidence" stays whole. A hyphen, en dash or
 * em dash (phone keyboards often turn " - " into " – ") works; the first one on the line splits it.
 */
const SEPARATOR = /\s[-–—]\s/

/** Read a pasted list: one pair per line, "English - Hebrew". Blank lines are ignored; bad lines are reported by number. */
export function parseBulk(text: string): { pairs: BulkPair[]; invalid: number[] } {
  const pairs: BulkPair[] = []
  const invalid: number[] = []
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    // A list copied from a bulleted note starts with "* " or "• ".
    const line = raw.replace(/^\s*[*•]\s+/, '').trim()
    if (!line) return
    const m = SEPARATOR.exec(line)
    const pair = m ? cleanPair(line.slice(0, m.index), line.slice(m.index + m[0].length)) : null
    if (pair) pairs.push({ line: i + 1, ...pair })
    else invalid.push(i + 1)
  })
  return { pairs, invalid }
}

/** Two pairs are the same when the English matches (ignoring case) and the Hebrew matches. */
export function pairKey(en: string, he: string): string {
  return `${en.normalize('NFC').toLowerCase()}\u0000${he.normalize('NFC')}`
}

export interface BulkPlan {
  /** Pairs to add, in list order. */
  add: BulkPair[]
  /** Already in this chapter. */
  inChapter: BulkPair[]
  /** Already in another chapter: a pair lives in one chapter only. */
  inOtherChapter: BulkPair[]
  /** Listed again further up in the pasted list. */
  repeated: BulkPair[]
}

/** Decide what a list adds to a chapter: only pairs that exist nowhere in the vocabulary yet, each once. */
export function planBulk(pairs: readonly BulkPair[], book: VocabBook, chapterId: string): BulkPlan {
  const here = new Set<string>()
  const elsewhere = new Set<string>()
  for (const c of book.chapters) for (const e of c.entries) (c.id === chapterId ? here : elsewhere).add(pairKey(e.en, e.he))
  const plan: BulkPlan = { add: [], inChapter: [], inOtherChapter: [], repeated: [] }
  const seen = new Set<string>()
  for (const p of pairs) {
    const key = pairKey(p.en, p.he)
    if (here.has(key)) plan.inChapter.push(p)
    else if (elsewhere.has(key)) plan.inOtherChapter.push(p)
    else if (seen.has(key)) plan.repeated.push(p)
    else {
      seen.add(key)
      plan.add.push(p)
    }
  }
  return plan
}

/** Where a pair already lives, if anywhere (for adding one word by hand). */
export function findPair(book: VocabBook, en: string, he: string): { chapter: VocabChapter; entry: VocabEntry } | undefined {
  const key = pairKey(en, he)
  for (const chapter of book.chapters) {
    const entry = chapter.entries.find((e) => pairKey(e.en, e.he) === key)
    if (entry) return { chapter, entry }
  }
  return undefined
}
