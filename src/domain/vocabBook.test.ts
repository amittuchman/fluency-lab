import { cleanPair, isOpen, markCard, position, progressKey, reconcileRun, sides, startRun, type Run, type VocabEntry } from './vocabBook'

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
