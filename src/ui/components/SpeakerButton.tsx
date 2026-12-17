import { useSayAloud } from '../hooks'

/** A speaker button that pronounces an English word or phrase. Hidden where the browser has no English voice. */
export function SpeakerButton({ text, small }: { text: string; small?: boolean }) {
  const { available, say } = useSayAloud(text)
  if (!available) return null
  return (
    <button
      type="button"
      onClick={say}
      aria-label={`Pronounce “${text}”`}
      title="Pronounce"
      className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 ${small ? 'h-8 w-8 text-base' : 'h-11 w-11 text-xl'}`}
    >
      🔊
    </button>
  )
}
