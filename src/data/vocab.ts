import { cleanPair, EMPTY_BOOK, findPair, markCard, planBulk, type BulkPair, type BulkPlan, progressKey, reconcileRun, startRun, type Direction, type Run, type VocabBook, type VocabChapter, type VocabEntry, type VocabProgress } from '../domain/vocabBook'
import { newId } from '../domain/util'
import { META, type Repos } from './repos'

/**
 * Vocabulary flashcards are kept in two `meta` records: the chapters and their words (synced between
 * devices and part of backups, like the cheat-sheets), and the practice progress (this device only, but
 * part of backups). Each change reads the latest value inside a transaction, so quick successive edits
 * never overwrite each other.
 */

export async function getBook(repos: Repos): Promise<VocabBook> {
  return (await repos.meta.get<VocabBook>(META.vocabBook)) ?? EMPTY_BOOK
}

export async function getProgress(repos: Repos): Promise<VocabProgress> {
  return (await repos.meta.get<VocabProgress>(META.vocabProgress)) ?? {}
}

async function updateBook(repos: Repos, change: (book: VocabBook) => VocabBook): Promise<void> {
  await repos.transaction(async () => {
    await repos.meta.set(META.vocabBook, change(await getBook(repos)))
  })
}

async function updateProgress(repos: Repos, change: (progress: VocabProgress) => VocabProgress): Promise<void> {
  await repos.transaction(async () => {
    await repos.meta.set(META.vocabProgress, change(await getProgress(repos)))
  })
}

const editChapter = (book: VocabBook, id: string, change: (c: VocabChapter) => VocabChapter): VocabBook => ({
  chapters: book.chapters.map((c) => (c.id === id ? change(c) : c)),
})

/** A new, empty chapter. Returns its id; null if the name is empty. */
export async function createChapter(repos: Repos, name: string, now = Date.now()): Promise<string | null> {
  const clean = name.trim().replace(/\s+/g, ' ')
  if (!clean) return null
  const id = newId()
  await updateBook(repos, (b) => ({ chapters: [...b.chapters, { id, name: clean, createdAt: now, entries: [] }] }))
  return id
}

export async function renameChapter(repos: Repos, id: string, name: string): Promise<void> {
  const clean = name.trim().replace(/\s+/g, ' ')
  if (clean) await updateBook(repos, (b) => editChapter(b, id, (c) => ({ ...c, name: clean })))
}

/** Delete a chapter with its words and its saved progress (the caller asks the user first). */
export async function deleteChapter(repos: Repos, id: string): Promise<void> {
  await updateBook(repos, (b) => ({ chapters: b.chapters.filter((c) => c.id !== id) }))
  await updateProgress(repos, (p) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith(`${id}|`))))
}

/**
 * Add a word or phrase with its Hebrew. A pair lives in one chapter only: if it exists anywhere already it is
 * not added again ('duplicate', with the chapter it is in).
 */
export async function addEntry(
  repos: Repos,
  chapterId: string,
  en: string,
  he: string,
): Promise<{ result: 'added' } | { result: 'invalid' } | { result: 'duplicate'; chapterName: string }> {
  const pair = cleanPair(en, he)
  if (!pair) return { result: 'invalid' }
  let outcome: Awaited<ReturnType<typeof addEntry>> = { result: 'added' }
  await updateBook(repos, (b) => {
    const found = findPair(b, pair.en, pair.he)
    if (found) {
      outcome = { result: 'duplicate', chapterName: found.chapter.name }
      return b
    }
    const entry: VocabEntry = { id: newId(), ...pair }
    return editChapter(b, chapterId, (c) => ({ ...c, entries: [...c.entries, entry] }))
  })
  return outcome
}

/**
 * Add a pasted list to a chapter in one save (one write, so it syncs like any other change). Pairs that already
 * exist in any chapter, or repeat in the list, are skipped. The plan is made on the latest saved vocabulary.
 */
export async function addEntries(repos: Repos, chapterId: string, pairs: readonly BulkPair[]): Promise<BulkPlan> {
  let plan: BulkPlan = { add: [], inChapter: [], inOtherChapter: [], repeated: [] }
  await updateBook(repos, (b) => {
    // Only complete pairs are saved (a pair with a side missing could only come from an unfixed unclear segment).
    plan = planBulk(pairs.filter((p) => cleanPair(p.en, p.he)), b, chapterId)
    if (!plan.add.length || !b.chapters.some((c) => c.id === chapterId)) return b
    const entries: VocabEntry[] = plan.add.map((p) => ({ id: newId(), en: p.en, he: p.he }))
    return editChapter(b, chapterId, (c) => ({ ...c, entries: [...c.entries, ...entries] }))
  })
  return plan
}

export async function editEntry(repos: Repos, chapterId: string, entryId: string, en: string, he: string): Promise<boolean> {
  const pair = cleanPair(en, he)
  if (!pair) return false
  await updateBook(repos, (b) => editChapter(b, chapterId, (c) => ({ ...c, entries: c.entries.map((e) => (e.id === entryId ? { ...e, ...pair } : e)) })))
  return true
}

export async function deleteEntry(repos: Repos, chapterId: string, entryId: string): Promise<void> {
  await updateBook(repos, (b) => editChapter(b, chapterId, (c) => ({ ...c, entries: c.entries.filter((e) => e.id !== entryId) })))
}

/** The saved practice of a chapter in one direction, brought in line with the chapter's words as they are now. */
export async function loadRun(repos: Repos, chapterId: string, direction: Direction): Promise<Run | undefined> {
  const [book, progress] = await Promise.all([getBook(repos), getProgress(repos)])
  const chapter = book.chapters.find((c) => c.id === chapterId)
  const run = progress[progressKey(chapterId, direction)]
  return chapter && run ? reconcileRun(run, chapter) : undefined
}

/** Begin a fresh practice (replacing any saved one) and save it. */
export async function startPractice(repos: Repos, chapterId: string, direction: Direction): Promise<Run | undefined> {
  const chapter = (await getBook(repos)).chapters.find((c) => c.id === chapterId)
  if (!chapter || chapter.entries.length === 0) return undefined
  const run = startRun(chapter)
  await updateProgress(repos, (p) => ({ ...p, [progressKey(chapterId, direction)]: run }))
  return run
}

/**
 * Mark the card being shown and save the new position straight away, so closing the page loses nothing.
 * Returns the run as saved.
 */
export async function markAndSave(repos: Repos, chapterId: string, direction: Direction, knew: boolean): Promise<Run | undefined> {
  const chapter = (await getBook(repos)).chapters.find((c) => c.id === chapterId)
  let saved: Run | undefined
  await updateProgress(repos, (p) => {
    const key = progressKey(chapterId, direction)
    const stored = p[key]
    if (!stored || !chapter) return p
    // The card shown is the one in the chapter as it is now (a word may have been deleted since).
    saved = markCard(reconcileRun(stored, chapter), knew)
    return { ...p, [key]: saved }
  })
  return saved
}
