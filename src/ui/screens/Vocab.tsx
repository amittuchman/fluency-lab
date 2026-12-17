import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { repos } from '../../data'
import { createChapter, deleteChapter, getBook, getProgress, renameChapter, startPractice } from '../../data/vocab'
import { DIRECTION_LABELS, DIRECTIONS, isOpen, position, progressKey, reconcileRun, type Direction, type VocabChapter, type VocabProgress } from '../../domain/vocabBook'
import { Button, Confirm, Empty, Modal, PageHeader } from '../components/ui'
import { useRepoQuery } from '../hooks'

/** Vocabulary flashcards: chapters of English ↔ Hebrew pairs, and where to start practicing them. */
export function Vocab() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [renaming, setRenaming] = useState<VocabChapter | null>(null)
  const [deleting, setDeleting] = useState<VocabChapter | null>(null)
  const [choosing, setChoosing] = useState<{ chapter: VocabChapter; direction: Direction } | null>(null)
  const data = useRepoQuery(async () => ({ book: await getBook(repos), progress: await getProgress(repos) }), [])

  if (!data) return <p className="muted">Loading…</p>
  const { book, progress } = data

  const begin = async (chapter: VocabChapter, direction: Direction) => {
    if (!(await startPractice(repos, chapter.id, direction))) return
    void navigate(`/vocab/${chapter.id}/practice/${direction}`)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Vocabulary cards" />
      <form
        className="card mb-4 flex flex-wrap items-end gap-2"
        onSubmit={async (e) => {
          e.preventDefault()
          const id = await createChapter(repos, name)
          if (id) {
            setName('')
            void navigate(`/vocab/${id}`)
          }
        }}
      >
        <label className="min-w-0 flex-1">
          <span className="label">New chapter</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Chapter name, e.g. Travel" dir="auto" maxLength={80} />
        </label>
        <Button variant="primary" type="submit" disabled={!name.trim()}>
          Create chapter
        </Button>
      </form>

      {book.chapters.length === 0 && <Empty title="No chapters yet.">Create a chapter, then add English words and phrases with their Hebrew.</Empty>}

      <div className="space-y-3">
        {book.chapters.map((chapter) => {
          const words = chapter.entries.length
          return (
            <div key={chapter.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="min-w-0 break-words font-medium" dir="auto">
                  {chapter.name}
                </h2>
                <span className="muted text-sm">
                  {words} {words === 1 ? 'word' : 'words'}
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {DIRECTIONS.map((direction) => {
                  const saved = progress[progressKey(chapter.id, direction)]
                  const run = saved ? reconcileRun(saved, chapter) : undefined
                  const open = isOpen(run)
                  const pos = open ? position(run) : null
                  return (
                    <Button
                      key={direction}
                      variant="primary"
                      disabled={words === 0}
                      className="flex-col !items-start gap-0 text-left"
                      onClick={() => (open ? setChoosing({ chapter, direction }) : void begin(chapter, direction))}
                    >
                      <span>{DIRECTION_LABELS[direction]}</span>
                      <span className="text-xs font-normal opacity-85">{pos ? `In progress: round ${pos.round}, card ${pos.card} of ${pos.of}` : 'Practice'}</span>
                    </Button>
                  )
                })}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link
                  to={`/vocab/${chapter.id}`}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Words
                </Link>
                <Button size="sm" variant="ghost" onClick={() => setRenaming(chapter)}>
                  Rename
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDeleting(chapter)}>
                  Delete
                </Button>
              </div>
            </div>
          )
        })}
      </div>

      {choosing && (
        <Modal title={`${choosing.chapter.name}: ${DIRECTION_LABELS[choosing.direction]}`} onClose={() => setChoosing(null)}>
          <ResumeChoice
            chapter={choosing.chapter}
            direction={choosing.direction}
            progress={progress}
            onContinue={() => void navigate(`/vocab/${choosing.chapter.id}/practice/${choosing.direction}`)}
            onRestart={() => void begin(choosing.chapter, choosing.direction)}
            onClose={() => setChoosing(null)}
          />
        </Modal>
      )}
      {renaming && <RenameChapter chapter={renaming} onClose={() => setRenaming(null)} />}
      {deleting && (
        <Confirm
          title={`Delete “${deleting.name}”?`}
          danger
          confirmLabel="Delete chapter"
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteChapter(repos, deleting.id)
            setDeleting(null)
          }}
          body={
            <p>
              Its {deleting.entries.length} {deleting.entries.length === 1 ? 'word' : 'words'} and your practice progress in it will be deleted. This cannot be undone.
            </p>
          }
        />
      )}
    </div>
  )
}

function ResumeChoice({
  chapter,
  direction,
  progress,
  onContinue,
  onRestart,
  onClose,
}: {
  chapter: VocabChapter
  direction: Direction
  progress: VocabProgress
  onContinue: () => void
  onRestart: () => void
  onClose: () => void
}) {
  const saved = progress[progressKey(chapter.id, direction)]
  const run = saved ? reconcileRun(saved, chapter) : undefined
  const pos = isOpen(run) ? position(run) : null
  return (
    <div className="space-y-3 text-sm">
      <p>{pos ? `You stopped in the middle of round ${pos.round}, at card ${pos.card} of ${pos.of}.` : 'This practice has no open progress.'}</p>
      <div className="flex flex-col gap-2">
        <Button variant="primary" onClick={onContinue}>
          Continue from where I stopped
        </Button>
        <Button onClick={onRestart}>Start over</Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function RenameChapter({ chapter, onClose }: { chapter: VocabChapter; onClose: () => void }) {
  const [name, setName] = useState(chapter.name)
  return (
    <Modal title="Rename chapter" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault()
          await renameChapter(repos, chapter.id, name)
          onClose()
        }}
      >
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus dir="auto" maxLength={80} aria-label="Chapter name" />
        <div className="flex justify-end">
          <Button variant="primary" type="submit" disabled={!name.trim()}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  )
}
