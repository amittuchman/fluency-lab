import { cleanPair, findPair, isOpen, markCard, parseBulk, planBulk, position, progressKey, reconcileRun, sides, startRun, type Run, type VocabEntry } from './vocabBook'

const entries = (n: number): VocabEntry[] => Array.from({ length: n }, (_, i) => ({ id: `w${i + 1}`, en: `word ${i + 1}`, he: `מילה ${i + 1}` }))
const chapter = (n: number) => ({ entries: entries(n) })
const play = (run: Run, answers: boolean[]) => answers.reduce(markCard, run)

describe('rounds', () => {
  it('round 1 is every card, in order', () => {
    const run = startRun(chapter(4))
    expect(run).toMatchObject({ round: 1, cards: ['w1', 'w2', 'w3', 'w4'], index: 0, missed: [], done: false })
    expect(position(run)).toEqual({ round: 1, card: 1, of: 4 })
  })

  it('a round with every card known ends the practice', () => {
    const run = play(startRun(chapter(3)), [true, true, true])
    expect(run.done).toBe(true)
    expect(run.round).toBe(1)
  })

  it('the next round opens by itself with only the cards marked "didn\'t know" in the round before', () => {
    let run = play(startRun(chapter(5)), [true, false, true, false, false])
    expect(run).toMatchObject({ round: 2, cards: ['w2', 'w4', 'w5'], index: 0, missed: [], done: false })
    // A card marked "knew it" is out for good; only this round's misses go on.
    run = play(run, [false, true, false])
    expect(run).toMatchObject({ round: 3, cards: ['w2', 'w5'], done: false })
    run = play(run, [true, true])
    expect(run.done).toBe(true)
    expect(run.round).toBe(3)
  })

  it('shows "round 2, card 3 of 7" the way you asked', () => {
    // 10 cards: 7 missed in round 1, then two cards done in round 2.
    let run = play(startRun(chapter(10)), [false, false, true, false, true, false, true, false, false, false])
    expect(position(run)).toEqual({ round: 2, card: 1, of: 7 })
    run = play(run, [false, false])
    expect(position(run)).toEqual({ round: 2, card: 3, of: 7 })
  })

  it('goes on until every card has been known', () => {
    let run = startRun(chapter(3))
    run = play(run, [false, false, false]) // round 1: all missed
    expect(run).toMatchObject({ round: 2, cards: ['w1', 'w2', 'w3'] })
    run = play(run, [true, false, false]) // w1 is out
    expect(run).toMatchObject({ round: 3, cards: ['w2', 'w3'] })
    run = play(run, [false, false])
    expect(run).toMatchObject({ round: 4, cards: ['w2', 'w3'] })
    run = play(run, [true, false]) // w2 is out
    expect(run).toMatchObject({ round: 5, cards: ['w3'], done: false })
    run = play(run, [true])
    expect(run).toMatchObject({ round: 5, done: true })
  })

  it('a finished practice does not move any more', () => {
    const done = play(startRun(chapter(1)), [true])
    expect(markCard(done, false)).toBe(done)
  })

  it('an empty chapter has nothing to practice', () => {
    expect(startRun(chapter(0)).done).toBe(true)
  })
})

describe('open practices', () => {
  it('only a practice stopped in the middle is open', () => {
    const fresh = startRun(chapter(3))
    expect(isOpen(undefined)).toBe(false)
    expect(isOpen(fresh)).toBe(false)
    expect(isOpen(markCard(fresh, true))).toBe(true)
    expect(isOpen(play(fresh, [true, true, true]))).toBe(false)
    // The first card of a later round is open: the first round is already behind you.
    expect(isOpen(play(fresh, [false, true, true]))).toBe(true)
  })
})

describe('words changed after a practice started', () => {
  it('deleted words drop out and the position stays on the same card', () => {
    const run = play(startRun(chapter(5)), [false, true, false]) // at w4; missed w1, w3
    const without = { entries: entries(5).filter((e) => e.id !== 'w1' && e.id !== 'w2') } // w1 and w2 deleted
    const next = reconcileRun(run, without)
    expect(next.cards).toEqual(['w3', 'w4', 'w5'])
    expect(next.missed).toEqual(['w3'])
    expect(next.cards[next.index]).toBe('w4')
  })

  it('deleting the card being shown moves on to the next one; deleting the last ones ends the round', () => {
    const run = play(startRun(chapter(3)), [true, false]) // at w3, missed w2
    expect(reconcileRun(run, { entries: entries(3).filter((e) => e.id !== 'w3') })).toMatchObject({ round: 2, cards: ['w2'], index: 0 })
    expect(reconcileRun(run, { entries: entries(3).filter((e) => e.id === 'w1') }).done).toBe(true)
  })

  it('words added later are not part of a practice that already started', () => {
    const run = play(startRun(chapter(2)), [true])
    expect(reconcileRun(run, chapter(4)).cards).toEqual(['w1', 'w2'])
  })
})

describe('helpers', () => {
  it('the front is Hebrew in one direction and English in the other', () => {
    const e = entries(1)[0]!
    expect(sides(e, 'he-en')).toEqual({ front: 'מילה 1', back: 'word 1', frontIsHebrew: true })
    expect(sides(e, 'en-he')).toEqual({ front: 'word 1', back: 'מילה 1', frontIsHebrew: false })
  })
  it('progress is kept per chapter and direction', () => {
    expect(progressKey('c1', 'he-en')).not.toBe(progressKey('c1', 'en-he'))
    expect(progressKey('c1', 'he-en')).not.toBe(progressKey('c2', 'he-en'))
  })
  it('a pair needs both sides; spaces are tidied', () => {
    expect(cleanPair('  give   up ', ' לוותר ')).toEqual({ en: 'give up', he: 'לוותר' })
    expect(cleanPair('give up', '  ')).toBeNull()
    expect(cleanPair('', 'לוותר')).toBeNull()
  })
})

describe('bulk import: reading a pasted list', () => {
  it('reads "English - Hebrew" lines; the dash needs a space on both sides so self-confidence stays whole', () => {
    const { pairs, invalid } = parseBulk(`figure out - להבין או למצוא פתרון
run into - להיתקל במקרה
self-confidence - ביטחון עצמי`)
    expect(invalid).toEqual([])
    expect(pairs).toEqual([
      { line: 1, en: 'figure out', he: 'להבין או למצוא פתרון' },
      { line: 2, en: 'run into', he: 'להיתקל במקרה' },
      { line: 3, en: 'self-confidence', he: 'ביטחון עצמי' },
    ])
  })

  it('ignores blank lines but keeps their numbers, so a reported line is the line you see', () => {
    const { pairs, invalid } = parseBulk('give up - לוותר\n\n   \nno separator here\nwell-known - ידוע\nbroken -\n- רק עברית\r\nlast - אחרון')
    expect(pairs.map((p) => [p.line, p.en])).toEqual([[1, 'give up'], [5, 'well-known'], [8, 'last']])
    expect(invalid).toEqual([4, 6, 7])
  })

  it('splits at the first spaced dash; extra spaces are tidied', () => {
    expect(parseBulk('  take   off  -  להמריא - או להסיר ').pairs).toEqual([{ line: 1, en: 'take off', he: 'להמריא - או להסיר' }])
  })

  it('accepts the en/em dash phone keyboards produce, and a leading bullet', () => {
    expect(parseBulk('give up – לוותר\n* run into — להיתקל\n• keep on - להמשיך').pairs.map((p) => p.en)).toEqual(['give up', 'run into', 'keep on'])
  })

  it('a hyphen without spaces is not a separator', () => {
    expect(parseBulk('self-confidence').invalid).toEqual([1])
    expect(parseBulk('self-confidence-ביטחון').invalid).toEqual([1])
  })
})

describe('bulk import: duplicates', () => {
  const book = {
    chapters: [
      { id: 'a', name: 'A', createdAt: 0, entries: [{ id: 'a1', en: 'give up', he: 'לוותר' }] },
      { id: 'b', name: 'B', createdAt: 0, entries: [{ id: 'b1', en: 'Run Into', he: 'להיתקל' }] },
    ],
  }
  const list = (text: string) => parseBulk(text).pairs

  it('skips pairs already in this chapter, in another chapter, and repeated in the list', () => {
    const plan = planBulk(
      list(`give up - לוותר
run into - להיתקל
keep on - להמשיך
keep on - להמשיך
KEEP ON  -  להמשיך
look up - לחפש`),
      book,
      'a',
    )
    expect(plan.add.map((p) => p.en)).toEqual(['keep on', 'look up'])
    expect(plan.inChapter.map((p) => p.line)).toEqual([1])
    expect(plan.inOtherChapter.map((p) => p.line)).toEqual([2]) // "Run Into" in chapter B, case ignored
    expect(plan.repeated.map((p) => p.line)).toEqual([4, 5])
  })

  it('the same English with a different Hebrew is a different pair', () => {
    const plan = planBulk(list('give up - להפסיק'), book, 'a')
    expect(plan.add).toHaveLength(1)
  })

  it('finds a pair wherever it lives', () => {
    expect(findPair(book, 'RUN INTO', 'להיתקל')?.chapter.name).toBe('B')
    expect(findPair(book, 'run into', 'אחר')).toBeUndefined()
  })
})

describe('bulk import: a whole list in one line', () => {
  const pairsOf = (text: string) => parseBulk(text).pairs.map((p) => [p.en, p.he])

  it('finds 3 cards in your example', () => {
    const { pairs, invalid } = parseBulk('Ambition - שאפתנות Self-discipline - משמעת עצמית Self-disciplined - בעל משמעת עצמית')
    expect(invalid).toEqual([])
    expect(pairs.map((p) => [p.en, p.he])).toEqual([
      ['Ambition', 'שאפתנות'],
      ['Self-discipline', 'משמעת עצמית'],
      ['Self-disciplined', 'בעל משמעת עצמית'],
    ])
    expect(pairs.every((p) => !p.unclear && p.line === 1)).toBe(true)
  })

  it('the switch from Hebrew to English starts the next pair, so multi-word phrases on both sides stay together', () => {
    expect(pairsOf('figure out - להבין או למצוא פתרון run into - להיתקל במקרה self-confidence - ביטחון עצמי')).toEqual([
      ['figure out', 'להבין או למצוא פתרון'],
      ['run into', 'להיתקל במקרה'],
      ['self-confidence', 'ביטחון עצמי'],
    ])
  })

  it('keeps hyphens inside words, in English and in Hebrew', () => {
    expect(pairsOf('Interdisciplinary - רב-תחומי Well-known - ידוע Up-to-date - מעודכן')).toEqual([
      ['Interdisciplinary', 'רב-תחומי'],
      ['Well-known', 'ידוע'],
      ['Up-to-date', 'מעודכן'],
    ])
  })

  it('accepts en/em dashes, invisible direction marks and extra spaces, as a phone paste may have them', () => {
    expect(pairsOf('Ambition – ‏שאפתנות‏   Self-discipline  —  משמעת עצמית')).toEqual([
      ['Ambition', 'שאפתנות'],
      ['Self-discipline', 'משמעת עצמית'],
    ])
  })

  it('a line with one pair works as before, and so do several lines; each line can be a list of its own', () => {
    const { pairs, invalid } = parseBulk('give up - לוותר\n\nA - אא B - בב\nrun into - להיתקל\nbad line')
    expect(pairs.map((p) => [p.line, p.en, p.he])).toEqual([
      [1, 'give up', 'לוותר'],
      [3, 'A', 'אא'],
      [3, 'B', 'בב'],
      [4, 'run into', 'להיתקל'],
    ])
    expect(invalid).toEqual([5])
  })

  it('a translation that contains a dash of its own is still one pair when no English follows it', () => {
    expect(pairsOf('take off - להמריא - או להסיר')).toEqual([['take off', 'להמריא - או להסיר']])
  })

  it('a long list on one line is read in full', () => {
    const text = Array.from({ length: 5000 }, (_, i) => `word${i} - מילה${i}`).join(' ')
    const { pairs, invalid } = parseBulk(text)
    expect(invalid).toEqual([])
    expect(pairs).toHaveLength(5000)
    expect(pairs[4999]).toMatchObject({ en: 'word4999', he: 'מילה4999' })
  })
})

describe('bulk import: a boundary that is a guess is marked, not hidden', () => {
  const unclearOf = (text: string) => parseBulk(text).pairs.filter((p) => p.unclear)

  it('English letters inside a translation make the split a guess (both pairs next to it are marked)', () => {
    const { pairs } = parseBulk('Word - מעבד Word מילים Next - הבא')
    expect(pairs.map((p) => [p.en, p.he])).toEqual([
      ['Word', 'מעבד Word מילים'],
      ['Next', 'הבא'],
    ])
    expect(pairs.every((p) => p.unclear?.raw === 'מעבד Word מילים Next')).toBe(true)
  })

  it('a number between the translation and the next phrase stays with the translation, and is marked', () => {
    const [a, b] = parseBulk('Item - פריט 2 Next - הבא').pairs
    expect(a).toMatchObject({ en: 'Item', he: 'פריט 2' })
    expect(b).toMatchObject({ en: 'Next', he: 'הבא' })
    expect(a!.unclear).toBeDefined()
    expect(b!.unclear).toBeDefined()
  })

  it('a lone punctuation mark after the translation belongs to it and is not a doubt', () => {
    const { pairs } = parseBulk('Wow - וואו ! Next - הבא')
    expect(pairs.map((p) => [p.en, p.he, !!p.unclear])).toEqual([
      ['Wow', 'וואו !', false],
      ['Next', 'הבא', false],
    ])
  })

  it('no English after a translation, or no Hebrew between two dashes, is marked and can be fixed', () => {
    const noEnglish = parseBulk('Alpha - אלף Beta - ב - ג Gamma - גמא').pairs
    expect(noEnglish.map((p) => !!p.unclear)).toEqual([false, true, true, false])
    expect(noEnglish[2]).toMatchObject({ en: '', he: 'ג' }) // empty side: it cannot be imported until fixed
    expect(unclearOf('A - x B - y').length).toBeGreaterThan(0) // English where Hebrew should be
  })

  it('Hebrew before the first dash, or none after the last, is marked', () => {
    expect(unclearOf('שלום Hello - היי World - עולם').length).toBeGreaterThan(0)
    expect(unclearOf('Hello - היי World - Earth').length).toBeGreaterThan(0)
  })

  it('a clear list has nothing marked', () => {
    expect(unclearOf('A - אא B - בב C - גג')).toEqual([])
  })
})
