import { useDeferredValue, useMemo, useState } from 'react'
import { repos } from '../../data'
import { addEntries } from '../../data/vocab'
import { parseBulk, planBulk, type VocabBook } from '../../domain/vocabBook'
import { Button } from './ui'

const PLACEHOLDER = 'figure out - להבין או למצוא פתרון\nrun into - להיתקל במקרה\nself-confidence - ביטחון עצמי'

/** Line numbers as a short list: "3, 7, 12 and 4 more". */
function lineList(lines: number[], max = 30): string {
  return lines.length <= max ? lines.join(', ') : `${lines.slice(0, max).join(', ')} and ${lines.length - max} more`
}

/**
 * Paste a whole list at once: one card per line, "English - Hebrew". Before anything is saved it shows how many
 * cards will be added and how many are skipped (already in this chapter, in another chapter, or listed twice).
 * Lines in the wrong format are reported by number and nothing is saved until they are fixed; the pasted text
 * stays in the box.
 */
export function VocabBulkImport({ book, chapterId, onDone, onClose }: { book: VocabBook; chapterId: string; onDone: (added: number) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  // A long list is parsed after typing settles, so pasting thousands of lines never blocks the screen.
  const deferred = useDeferredValue(text)
  const { plan, invalid, lines } = useMemo(() => {
    const parsed = parseBulk(deferred)
    return { plan: planBulk(parsed.pairs, book, chapterId), invalid: parsed.invalid, lines: parsed.pairs.length + parsed.invalid.length }
  }, [deferred, book, chapterId])
  const pending = deferred !== text
  const skipped = plan.inChapter.length + plan.inOtherChapter.length + plan.repeated.length
  const canImport = !pending && !saving && invalid.length === 0 && plan.add.length > 0

  const save = async () => {
    setSaving(true)
    try {
      // Pairs are read again from the latest saved words, so what is added is exactly what is new right now.
      const saved = await addEntries(repos, chapterId, parseBulk(text).pairs)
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
            One card per line: English, a dash with a space on each side, then the Hebrew. Blank lines are ignored.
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

      {lines > 0 && (
        <div className="space-y-1.5 text-sm" role="status" aria-live="polite">
          {invalid.length > 0 && (
            <p className="text-rose-700 dark:text-rose-300">
              {invalid.length === 1 ? 'Line' : 'Lines'} in the wrong format: <strong>{lineList(invalid)}</strong>. Each line should look like “English - Hebrew”. Fix {invalid.length === 1 ? 'it' : 'them'} to import.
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
