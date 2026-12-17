import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { repos } from '../../data'
import { addEntry, deleteEntry, editEntry, getBook } from '../../data/vocab'
import type { VocabEntry } from '../../domain/vocabBook'
import { Button, Confirm, Empty, PageHeader } from '../components/ui'
import { SpeakerButton } from '../components/SpeakerButton'
import { VocabBulkImport } from '../components/VocabBulkImport'
import { useRepoQuery } from '../hooks'

/** The words of one chapter: add, edit and delete English ↔ Hebrew pairs by hand. */
export function VocabWords() {
  const { id = '' } = useParams()
  const book = useRepoQuery(() => getBook(repos), [])
  const [en, setEn] = useState('')
  const [he, setHe] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<VocabEntry | null>(null)
  const [bulk, setBulk] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const enRef = useRef<HTMLInputElement>(null)

  if (!book) return <p className="muted">Loading…</p>
  const chapter = book.chapters.find((c) => c.id === id)
  if (!chapter)
    return (
      <Empty title="Chapter not found.">
        <Link to="/vocab" className="text-sky-700 underline dark:text-sky-300">
          Back to the chapters
        </Link>
      </Empty>
    )

  const add = async () => {
    const [english, hebrew] = [en, he]
    if (!english.trim() || !hebrew.trim()) return
    setNotice(null)
    // Clear first, so what is typed straight after Enter starts a new word instead of joining this one.
    setEn('')
    setHe('')
    enRef.current?.focus()
    const saved = await addEntry(repos, chapter.id, english, hebrew)
    if (saved.result !== 'added') {
      setEn(english)
      setHe(hebrew)
      if (saved.result === 'duplicate') setNotice({ tone: 'warn', text: `This pair is already in “${saved.chapterName}”, so it was not added again.` })
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={chapter.name}>
        <Link to="/vocab" className="rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-slate-200/60 dark:hover:bg-slate-800">
          ← Chapters
        </Link>
      </PageHeader>

      <form
        className="card mb-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void add()
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            <span className="label">English word or phrase</span>
            <input
              ref={enRef}
              className="input"
              dir="ltr"
              lang="en"
              value={en}
              onChange={(e) => setEn(e.target.value)}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
            />
          </label>
          <label>
            <span className="label">Hebrew translation or meaning</span>
            <input className="input he" dir="rtl" lang="he" value={he} onChange={(e) => setHe(e.target.value)} />
          </label>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button onClick={() => setBulk((open) => !open)} aria-expanded={bulk}>
            Bulk import
          </Button>
          <Button variant="primary" type="submit" disabled={!en.trim() || !he.trim()}>
            Add word
          </Button>
        </div>
      </form>

      {notice && (
        <p className={`mb-4 text-sm ${notice.tone === 'warn' ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`} role="status">
          {notice.text}
        </p>
      )}
      {bulk && (
        <VocabBulkImport
          book={book}
          chapterId={chapter.id}
          onClose={() => setBulk(false)}
          onDone={(added) => {
            setBulk(false)
            setNotice({ tone: 'ok', text: `Imported ${added} ${added === 1 ? 'card' : 'cards'}.` })
          }}
        />
      )}

      {chapter.entries.length === 0 ? (
        <Empty title="No words in this chapter yet.">Add the first pair above.</Empty>
      ) : (
        <div className="card divide-y divide-slate-100 p-0 dark:divide-slate-800">
          <p className="muted px-4 py-2 text-xs">
            {chapter.entries.length} {chapter.entries.length === 1 ? 'word' : 'words'}
          </p>
          {chapter.entries.map((entry) =>
            editing === entry.id ? (
              <EditRow key={entry.id} chapterId={chapter.id} entry={entry} onDone={() => setEditing(null)} />
            ) : (
              <div key={entry.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <div className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
                  <span className="break-words" dir="ltr" lang="en">
                    {entry.en}
                  </span>
                  <span className="he break-words sm:text-right" dir="rtl" lang="he">
                    {entry.he}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <SpeakerButton text={entry.en} small />
                  <Button size="sm" variant="ghost" onClick={() => setEditing(entry.id)} aria-label={`Edit ${entry.en}`}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(entry)} aria-label={`Delete ${entry.en}`}>
                    Delete
                  </Button>
                </div>
              </div>
            ),
          )}
        </div>
      )}

      {deleting && (
        <Confirm
          title="Delete this word?"
          danger
          confirmLabel="Delete word"
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteEntry(repos, chapter.id, deleting.id)
            setDeleting(null)
          }}
          body={
            <p>
              <span dir="ltr">{deleting.en}</span> — <span className="he" dir="rtl" lang="he">{deleting.he}</span>
            </p>
          }
        />
      )}
    </div>
  )
}

function EditRow({ chapterId, entry, onDone }: { chapterId: string; entry: VocabEntry; onDone: () => void }) {
  const [en, setEn] = useState(entry.en)
  const [he, setHe] = useState(entry.he)
  return (
    <form
      className="space-y-2 px-4 py-3"
      onSubmit={async (e) => {
        e.preventDefault()
        if (await editEntry(repos, chapterId, entry.id, en, he)) onDone()
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" dir="ltr" lang="en" value={en} onChange={(e) => setEn(e.target.value)} aria-label="English" autoFocus />
        <input className="input he" dir="rtl" lang="he" value={he} onChange={(e) => setHe(e.target.value)} aria-label="Hebrew" />
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={!en.trim() || !he.trim()}>
          Save
        </Button>
      </div>
    </form>
  )
}
