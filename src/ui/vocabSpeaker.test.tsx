import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { db, repos } from '../data'
import { initialize } from '../data/services'
import { addEntry, createChapter } from '../data/vocab'
import { SettingsContext } from './hooks'
import { VocabPractice } from './screens/VocabPractice'
import { VocabWords } from './screens/VocabWords'

/** A stand-in for the browser's speech synthesis that records what would be said. */
const spoken: Array<{ text: string; lang: string; rate: number }> = []
class FakeUtterance {
  lang = ''
  rate = 1
  voice: unknown = null
  constructor(public text: string) {}
}
const voice = { voiceURI: 'en-us', lang: 'en-US', name: 'English' }

function stubSpeech(voices: unknown[] = [voice]) {
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance)
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => voices,
    addEventListener: () => {},
    removeEventListener: () => {},
    cancel: () => {},
    speak: (u: FakeUtterance) => spoken.push({ text: u.text, lang: u.lang, rate: u.rate }),
  })
}

beforeEach(async () => {
  spoken.length = 0
  await db.delete()
  await db.open()
  await initialize(repos)
})
afterEach(() => {
  // Unmount first: the screens still use the speech engine while they are torn down.
  cleanup()
  vi.unstubAllGlobals()
})

async function chapter() {
  const id = (await createChapter(repos, 'Character'))!
  await addEntry(repos, id, 'Ambition', 'שאפתנות')
  await addEntry(repos, id, 'self-discipline', 'משמעת עצמית')
  return id
}
/** The screens as the app renders them: inside the settings context, so Settings' voice speed applies. */
const openApp = async (path: string) =>
  render(
    <SettingsContext.Provider value={await repos.settings.get()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/vocab/:id" element={<VocabWords />} />
          <Route path="/vocab/:id/practice/:dir" element={<VocabPractice />} />
        </Routes>
      </MemoryRouter>
    </SettingsContext.Provider>,
  )

describe('speaker button', () => {
  it('English → Hebrew: the speaker is there from the start and says the English phrase in English', async () => {
    stubSpeech()
    const user = userEvent.setup()
    const id = await chapter()
    await openApp(`/vocab/${id}/practice/en-he`)
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    await user.click(await screen.findByRole('button', { name: 'Pronounce “Ambition”' }))
    expect(spoken).toEqual([{ text: 'Ambition', lang: 'en-US', rate: 1 }])
    // Still the English after the card is turned over.
    await user.click(screen.getByRole('button', { name: /^Card/ }))
    await user.click(screen.getByRole('button', { name: 'Pronounce “Ambition”' }))
    expect(spoken.map((s) => s.text)).toEqual(['Ambition', 'Ambition'])
  })

  it('Hebrew → English: no speaker before the flip (it would give the answer away); after it, the English is spoken', async () => {
    stubSpeech()
    const user = userEvent.setup()
    const id = await chapter()
    await openApp(`/vocab/${id}/practice/he-en`)
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    await screen.findByText('שאפתנות')
    expect(screen.queryByRole('button', { name: /Pronounce/ })).not.toBeInTheDocument()
    await user.keyboard('r')
    expect(spoken).toEqual([]) // the R key does not give it away either

    await user.click(screen.getByRole('button', { name: /^Card/ }))
    await user.click(screen.getByRole('button', { name: 'Pronounce “Ambition”' }))
    expect(spoken).toEqual([{ text: 'Ambition', lang: 'en-US', rate: 1 }])
    await user.keyboard('r')
    expect(spoken.map((s) => s.text)).toEqual(['Ambition', 'Ambition'])
  })

  it('every word in the chapter list has a speaker for its English', async () => {
    stubSpeech()
    const user = userEvent.setup()
    const id = await chapter()
    await openApp(`/vocab/${id}`)
    await user.click(await screen.findByRole('button', { name: 'Pronounce “self-discipline”' }))
    expect(spoken.map((s) => s.text)).toEqual(['self-discipline'])
  })

  it('uses the speed chosen in Settings', async () => {
    stubSpeech()
    const user = userEvent.setup()
    await repos.settings.save({ ...(await repos.settings.get()), ttsRate: 0.7 })
    const id = await chapter()
    await openApp(`/vocab/${id}`)
    await user.click(await screen.findByRole('button', { name: 'Pronounce “Ambition”' }))
    expect(spoken[0]!.rate).toBe(0.7)
  })

  it('no English voice in the browser: no speaker button, nothing broken', async () => {
    stubSpeech([])
    const user = userEvent.setup()
    const id = await chapter()
    await openApp(`/vocab/${id}/practice/en-he`)
    await user.click(await screen.findByRole('button', { name: 'Start' }))
    expect(await screen.findByText('Round 1, card 1 of 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Pronounce/ })).not.toBeInTheDocument()
  })
})
