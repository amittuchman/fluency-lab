import { useDeferredValue, useMemo, useState } from 'react'
import { repos } from '../../data'
import { addEntries } from '../../data/vocab'
import { cleanPair, parseBulk, planBulk, type BulkPair, type VocabBook } from '../../domain/vocabBook'
import { Button } from './ui'

const PLACEHOLDER = 'figure out - להבין או למצוא פתרון\nrun into - להיתקל במקרה\nself-confidence - ביטחון עצמי'

/** Line numbers as a short list: "3, 7, 12 and 4 more". */
function lineList(lines: number[], max = 30): string {
  return lines.length <= max ? lines.join(', ') : `${lines.slice(0, max).join(', ')} and ${lines.length - max} more`
}

/** What identifies an unclear pair while its text is being edited (the line number can shift as the text changes). */
const unclearKey = (p: BulkPair) => `${p.en}\u0000${p.he}\u0000${p.unclear?.raw ?? ''}`

/**
 * Paste a whole list at once: "English - Hebrew" pairs, one per line or many in one long line. Before anything is
 * saved it shows how many cards will be added and how many are skipped (already in this chapter, in another
 * chapter, or listed twice). Lines in the wrong format are reported by number and nothing is saved until they are
 * fixed. Where the split between two pairs is a guess, the segment is shown for checking and fixing first. The
 * pasted text stays in the box throughout.
 */
export function VocabBulkImport({ book, chapterId, onDone, onClose }: { book: VocabBook; chapterId: string; onDone: (added: number) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  /** Unclear pairs the user has checked, with the text they confirmed. */
  const [confirmed, setConfirmed] = useState<Record<string, { en: string; he: string }>>({})
  // A long list is parsed after typing settles, so pasting thousands of lines never blocks the screen.
  const deferred = useDeferredValue(text)
  const parsed = useMemo(() => parseBulk(deferred), [deferred])
  const unclear = useMemo(() => parsed.pairs.filter((p) => p.unclear), [parsed])
  const pending = unclear.filter((p) => !confirmed[unclearKey(p)])
  // The pairs that count: clear ones, and unclear ones once checked (with the text as confirmed).
  const final = useMemo(
    () =>
      parsed.pairs.flatMap((p): BulkPair[] => {
        if (!p.unclear) return [p]
        const fix = confirmed[unclearKey(p)]
        return fix ? [{ line: p.line, ...fix }] : []
      }),
    [parsed, confirmed],
  )
  const plan = useMemo(() => planBulk(final, book, chapterId), [final, book, chapterId])
  const lines = parsed.pairs.length + parsed.invalid.length
  const typing = deferred !== text
  const skipped = plan.inChapter.length + plan.inOtherChapter.length + plan.repeated.length
  const canImport = !typing && !saving && parsed.invalid.length === 0 && pending.length === 0 && plan.add.length > 0

  /** Accept the guess for every pending segment that has both sides (an empty side still has to be filled in). */
  const confirmAll = () =>
    setConfirmed((c) => {
      const next = { ...c }
      for (const p of pending) {
        const pair = cleanPair(p.en, p.he)
        if (pair) next[unclearKey(p)] = pair
      }
      return next
    })

  const save = async () => {
    setSaving(true)
    try {
      // Pairs are read again from the latest saved words, so what is added is exactly what is new right now.
      const saved = await addEntries(repos, chapterId, final)
      onDone(saved.add.length)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card mb-4 space-y-3" aria-label="Bulk import">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="font-medium">Bulk import</h2>
          <p className="muted text-sm">
            Pairs as “English - Hebrew” (a dash with a space on each side): one per line, or a whole list in one line. Blank lines are ignored.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>

      <textarea
        className="input min-h-64 font-mono text-base"
        dir="ltr"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={PLACEHOLDER}
        aria-label="Pasted list"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        autoFocus
      />

      {unclear.length > 0 && (
        <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40" aria-label="Segments to check">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
              {pending.length > 0
                ? `Check ${pending.length} ${pending.length === 1 ? 'pair' : 'pairs'} before importing: where it starts or ends was a guess.`
                : 'All unclear segments checked.'}
            </p>
            {pending.length > 1 && (
              <Button size="sm" onClick={confirmAll}>
                Confirm all as shown
              </Button>
            )}
          </div>
          {unclear.map((p) => (
            <UnclearRow key={unclearKey(p)} pair={p} done={confirmed[unclearKey(p)]} onConfirm={(fix) => setConfirmed((c) => ({ ...c, [unclearKey(p)]: fix }))} />
          ))}
        </div>
      )}

      {lines > 0 && (
        <div className="space-y-1.5 text-sm" role="status" aria-live="polite">
          {parsed.invalid.length > 0 && (
            <p className="text-rose-700 dark:text-rose-300">
              {parsed.invalid.length === 1 ? 'Line' : 'Lines'} in the wrong format: <strong>{lineList(parsed.invalid)}</strong>. Each pair should look like “English - Hebrew”. Fix {parsed.invalid.length === 1 ? 'it' : 'them'} to import.
            </p>
          )}
          <p>
            <strong>{plan.add.length}</strong> {plan.add.length === 1 ? 'card' : 'cards'} will be added
            {skipped > 0 && (
              <span className="muted">
                {' '}
                · skipped {skipped} duplicate {skipped === 1 ? 'pair' : 'pairs'}
              </span>
            )}
            {pending.length > 0 && <span className="muted"> · {pending.length} to check</span>}
          </p>
          {skipped > 0 && (
            <ul className="muted list-disc space-y-0.5 pl-5 text-xs">
              {plan.inChapter.length > 0 && <li>{plan.inChapter.length} already in this chapter</li>}
              {plan.inOtherChapter.length > 0 && <li>{plan.inOtherChapter.length} already in another chapter</li>}
              {plan.repeated.length > 0 && <li>{plan.repeated.length} listed more than once (kept once)</li>}
            </ul>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <Button variant="primary" onClick={() => void save()} disabled={!canImport}>
          {saving ? 'Importing…' : 'Import'}
        </Button>
      </div>
    </section>
  )
}

/** One segment whose split was a guess: the text it came from, and both sides to correct. */
function UnclearRow({ pair, done, onConfirm }: { pair: BulkPair; done: { en: string; he: string } | undefined; onConfirm: (fix: { en: string; he: string }) => void }) {
  const [en, setEn] = useState(done?.en ?? pair.en)
  const [he, setHe] = useState(done?.he ?? pair.he)
  const valid = cleanPair(en, he)
  const same = !!done && !!valid && done.en === valid.en && done.he === valid.he
  return (
    <div className="space-y-2 rounded-md bg-white/70 p-2.5 text-sm dark:bg-slate-900/60">
      <p className="text-xs text-amber-900 dark:text-amber-200">
        Line {pair.line}: {pair.unclear!.reason}
      </p>
      <p className="break-words rounded bg-amber-100 px-2 py-1 text-xs dark:bg-amber-900/40" dir="auto">
        {pair.unclear!.raw || '(nothing)'}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" dir="ltr" lang="en" value={en} onChange={(e) => setEn(e.target.value)} aria-label={`English, line ${pair.line}: ${pair.en}`} />
        <input className="input he" dir="rtl" lang="he" value={he} onChange={(e) => setHe(e.target.value)} aria-label={`Hebrew, line ${pair.line}: ${pair.he}`} />
      </div>
      <div className="flex justify-end">
        <Button size="sm" variant={same ? 'secondary' : 'primary'} disabled={!valid || same} onClick={() => valid && onConfirm(valid)}>
          {same ? 'Checked ✓' : 'Confirm'}
        </Button>
      </div>
    </div>
  )
}
