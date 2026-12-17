import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { repos } from '../../data'
import { getBook, getProgress, markAndSave, startPractice } from '../../data/vocab'
import { DIRECTION_LABELS, DIRECTIONS, position, progressKey, reconcileRun, sides } from '../../domain/vocabBook'
import { SpeakerButton } from '../components/SpeakerButton'
import { Button, Empty, Kbd } from '../components/ui'
import { useRepoQuery, useSayAloud } from '../hooks'

/**
 * One flashcard at a time: tap to see the answer, then "Knew it" or "Didn't know". The position is read from
 * (and saved to) storage on every mark, so leaving, refreshing or closing the app loses nothing.
 */
export function VocabPractice() {
  const { id = '', dir = '' } = useParams()
  const direction = DIRECTIONS.find((d) => d === dir)
  const data = useRepoQuery(async () => ({ book: await getBook(repos), progress: await getProgress(repos) }), [])
  const [flipped, setFlipped] = useState(false)
  const busy = useRef(false)

  const chapter = data?.book.chapters.find((c) => c.id === id)
  const saved = data && direction ? data.progress[progressKey(id, direction)] : undefined
  const run = chapter && saved ? reconcileRun(saved, chapter) : undefined
  const entry = chapter && run && !run.done ? chapter.entries.find((e) => e.id === run.cards[run.index]) : undefined

  // The English side is the one to pronounce. In Hebrew → English it is only known after the card is flipped,
  // so the speaker never gives the answer away.
  const english = entry?.en ?? ''
  const englishShown = !!entry && (direction === 'en-he' || flipped)
  const { available: canSay, say } = useSayAloud(english)

  const mark = useCallback(
    async (knew: boolean) => {
      if (!direction || busy.current) return
      busy.current = true
      try {
        await markAndSave(repos, id, direction, knew)
        setFlipped(false)
      } finally {
        busy.current = false
      }
    },
    [id, direction],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !entry) return
      if (e.key.toLowerCase() === 'r' && englishShown && canSay) {
        e.preventDefault()
        say()
      } else if (!flipped && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setFlipped(true)
      } else if (flipped && (e.key === '1' || e.key === '2')) {
        e.preventDefault()
        void mark(e.key === '2')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [entry, flipped, mark, englishShown, canSay, say])

  if (!data) return <p className="muted">Loading…</p>
  if (!direction || !chapter)
    return (
      <Empty title="Chapter not found.">
        <Link to="/vocab" className="text-sky-700 underline dark:text-sky-300">
          Back to the chapters
        </Link>
      </Empty>
    )

  const back = (
    <Link to="/vocab" className="rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-slate-200/60 dark:hover:bg-slate-800">
      ← Chapters
    </Link>
  )
  const header = (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold" dir="auto">
          {chapter.name}
        </h1>
        <p className="muted text-sm">{DIRECTION_LABELS[direction]}</p>
      </div>
      {back}
    </div>
  )

  if (!run) {
    return (
      <div className="mx-auto max-w-xl">
        {header}
        <div className="card space-y-3 py-8 text-center">
          {chapter.entries.length === 0 ? (
            <p>This chapter has no words yet.</p>
          ) : (
            <>
              <p>
                {chapter.entries.length} {chapter.entries.length === 1 ? 'card' : 'cards'} ready.
              </p>
              <Button variant="primary" size="lg" onClick={() => void startPractice(repos, id, direction)}>
                Start
              </Button>
            </>
          )}
        </div>
      </div>
    )
  }

  if (run.done) {
    return (
      <div className="mx-auto max-w-xl">
        {header}
        <div className="card space-y-4 py-10 text-center" role="status">
          <p className="text-2xl font-semibold">Done! 🎉</p>
          <p className="muted">
            You knew every card
            {run.round > 1 ? ` after ${run.round} rounds` : ' in the first round'}.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" onClick={() => void startPractice(repos, id, direction)}>
              Start a new practice
            </Button>
            {back}
          </div>
        </div>
      </div>
    )
  }

  const pos = position(run)
  if (!entry) return <p className="muted">Loading…</p>
  const { front, back: answer, frontIsHebrew } = sides(entry, direction)
  const text = (value: string, hebrew: boolean, size: string) => (
    <p className={`${size} break-words font-semibold ${hebrew ? 'he' : ''}`} dir={hebrew ? 'rtl' : 'ltr'} lang={hebrew ? 'he' : 'en'}>
      {value}
    </p>
  )

  return (
    <div className="mx-auto max-w-xl">
      {header}
      <p className="mb-1 text-sm font-medium tabular-nums" aria-live="polite">
        Round {pos.round}, card {pos.card} of {pos.of}
      </p>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden="true">
        <div className="h-full bg-sky-500 transition-all" style={{ width: `${((pos.card - 1) / pos.of) * 100}%` }} />
      </div>

      {/* A fixed-height row, so the card does not jump when the speaker appears after the flip. */}
      <div className={`mb-2 flex h-11 items-center justify-end gap-2 ${englishShown ? '' : 'invisible'}`}>
        {canSay && <span className="muted hidden text-xs sm:inline"><Kbd>R</Kbd></span>}
        {englishShown && <SpeakerButton text={entry.en} />}
      </div>
      <button
        type="button"
        onClick={() => setFlipped(true)}
        disabled={flipped}
        aria-label={flipped ? 'Card, answer shown' : 'Card: tap to show the translation'}
        className="card flex min-h-56 w-full flex-col items-center justify-center gap-4 px-6 py-8 text-center disabled:cursor-default"
      >
        {flipped ? (
          <>
            <div className="muted max-w-full">{text(front, frontIsHebrew, 'text-lg')}</div>
            <div className="h-px w-16 bg-slate-300 dark:bg-slate-700" />
            <div className="max-w-full">{text(answer, !frontIsHebrew, 'text-3xl')}</div>
          </>
        ) : (
          <>
            <div className="max-w-full">{text(front, frontIsHebrew, 'text-3xl')}</div>
            <p className="muted text-sm">
              Tap to show the translation <span className="hidden sm:inline">· <Kbd>Space</Kbd></span>
            </p>
          </>
        )}
      </button>

      {flipped && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button size="lg" variant="danger" onClick={() => void mark(false)}>
            Didn't know <span className="hidden sm:inline"><Kbd>1</Kbd></span>
          </Button>
          <Button size="lg" variant="primary" className="!bg-emerald-600 hover:!bg-emerald-700" onClick={() => void mark(true)}>
            Knew it <span className="hidden sm:inline"><Kbd>2</Kbd></span>
          </Button>
        </div>
      )}
    </div>
  )
}
