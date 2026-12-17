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

/** A boundary the parser had to guess: what was unclear, and the stretch of text it looked at. */
export interface Unclear {
  reason: string
  raw: string
}

/** A pair from a pasted list, with the line it came from (1-based, counting blank lines). */
export interface BulkPair {
  line: number
  en: string
  he: string
  /** Set when the split between this pair and its neighbour is a guess: to be checked before importing. */
  unclear?: Unclear
}

const HEBREW = /[\u0590-\u05ff]/
const LATIN = /[A-Za-z]/
/** Invisible direction marks that Hebrew text and phone keyboards slip into pasted text. */
const BIDI_MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
/**
 * The separator is a dash with a space on each side (so "self-confidence" and "רב-תחומי" stay whole), as its own
 * word. A hyphen, en dash or em dash works: phone keyboards often turn " - " into " – ".
 */
const isDash = (token: string) => token === '-' || token === '–' || token === '—'

type Draft = Pick<BulkPair, 'en' | 'he' | 'unclear'>

/**
 * Split one line into pairs. One dash: "English - Hebrew", as before. Several dashes: a list written on one line
 * ("A - אא B - בב"); each Hebrew→English switch between two dashes starts the next pair. Anything that cannot be
 * told apart for sure (English letters inside a translation, nothing between two dashes, …) is marked unclear.
 * Null: the line is not in the format.
 */
function parseLineWords(tokens: string[]): Draft[] | null {
  const dashes = tokens.flatMap((t, i) => (isDash(t) ? [i] : []))
  if (dashes.length === 0) return null
  const first = tokens.slice(0, dashes[0])
  const last = tokens.slice(dashes[dashes.length - 1]! + 1)
  if (!first.length || !last.length) return null
  const one = (en: string[], he: string[]): Draft[] => [{ en: en.join(' '), he: he.join(' ') }]
  if (dashes.length === 1) return one(first, last)

  const gaps = dashes.slice(0, -1).map((d, i) => tokens.slice(d + 1, dashes[i + 1]))
  // No English letters between any two dashes: it is one pair whose translation contains dashes.
  if (gaps.every((g) => !g.some((t) => LATIN.test(t)))) return one(first, tokens.slice(dashes[0]! + 1))

  const english: string[][] = [first]
  const hebrew: string[][] = []
  const unclear: Array<Unclear | undefined> = Array(dashes.length).fill(undefined)
  const flag = (i: number, reason: string, raw: string) => {
    unclear[i] = unclear[i + 1] = { reason, raw }
  }
  gaps.forEach((gap, i) => {
    const raw = gap.join(' ')
    const lastHebrew = gap.reduce((at, t, k) => (HEBREW.test(t) ? k : at), -1)
    if (lastHebrew === -1) {
      // No Hebrew at all between two dashes: nothing to tell the translation from the next phrase.
      hebrew.push(gap.slice(0, 1))
      english.push(gap.slice(1))
      return flag(i, 'There is no Hebrew between these two dashes.', raw)
    }
    const rest = gap.slice(lastHebrew + 1)
    const firstLatin = rest.findIndex((t) => LATIN.test(t))
    // Words without letters right after the translation (a number, a "!") are kept with it: a stray "2" or "?"
    // belongs to the translation far more often than it starts the next English phrase.
    const stuck = firstLatin === -1 ? rest.length : firstLatin
    hebrew.push(gap.slice(0, lastHebrew + 1 + stuck))
    english.push(rest.slice(stuck))
    if (firstLatin === -1) flag(i, 'No English phrase follows this translation.', raw)
    else if (rest.slice(0, stuck).some((t) => /\p{N}/u.test(t))) flag(i, 'There is a number between the translation and the next English phrase: it was kept with the translation.', raw)
    else if (gap.slice(0, lastHebrew).some((t) => LATIN.test(t))) flag(i, 'The translation has English letters in it, so the start of the next phrase is a guess.', raw)
  })
  hebrew.push(last)
  if (first.some((t) => HEBREW.test(t))) unclear[0] ??= { reason: 'Hebrew text before the first dash.', raw: first.join(' ') }
  if (!last.some((t) => HEBREW.test(t))) unclear[dashes.length - 1] ??= { reason: 'No Hebrew after the last dash.', raw: last.join(' ') }
  return english.map((en, i) => ({ en: en.join(' '), he: hebrew[i]!.join(' '), ...(unclear[i] ? { unclear: unclear[i] } : {}) }))
}

/**
 * Read a pasted list: "English - Hebrew" pairs, one per line or several in one long line (the Hebrew→English
 * switch marks where the next pair starts). Blank lines are ignored; lines in the wrong format are reported by
 * number (counting blank lines). Pairs whose boundary is a guess carry `unclear`.
 */
export function parseBulk(text: string): { pairs: BulkPair[]; invalid: number[] } {
  const pairs: BulkPair[] = []
  const invalid: number[] = []
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    // A list copied from a bulleted note starts with "* " or "• ".
    const line = raw.replace(BIDI_MARKS, '').replace(/^\s*[*•]\s+/, '').trim()
    if (!line) return
    const drafts = parseLineWords(line.split(/\s+/))
    const clean = drafts?.map((d) => ({ ...d, en: d.en.trim(), he: d.he.trim() }))
    // A pair with a side missing is only allowed when it is marked unclear (so it can be fixed).
    if (clean && clean.length && clean.every((d) => d.unclear || (d.en && d.he))) clean.forEach((d) => pairs.push({ line: i + 1, ...d }))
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
