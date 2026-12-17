import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { db, repos } from '../data'
import { initialize } from '../data/services'
import { addEntry, createChapter, getBook, getProgress } from '../data/vocab'
import { META } from '../data/repos'
import { Vocab } from './screens/Vocab'
import { VocabPractice } from './screens/VocabPractice'
import { VocabWords } from './screens/VocabWords'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await initialize(repos)
})

/** The three screens, as the app routes them. Rendering again on the same database is a page refresh. */
function openApp(path = '/vocab') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/vocab" element={<Vocab />} />
        <Route path="/vocab/:id" element={<VocabWords />} />
        <Route path="/vocab/:id/practice/:dir" element={<VocabPractice />} />
      </Routes>
    </MemoryRouter>,
  )
}

const WORDS: Array<[string, string]> = [
  ['reluctant', 'מסויג'],
  ['give up', 'לוותר'],
  ['trade-off', 'פשרה'],
]

async function chapterWithWords() {
  const id = (await createChapter(repos, 'Travel'))!
  for (const [en, he] of WORDS) await addEntry(repos, id, en, he)
  return id
}

const card = () => screen.findByRole('button', { name: /^Card/ })
const flip = async (user: ReturnType<typeof userEvent.setup>) => user.click(await card())
const mark = async (user: ReturnType<typeof userEvent.setup>, knew: boolean) => {
  await flip(user)
  await user.click(screen.getByRole('button', { name: knew ? /Knew it/ : /Didn't know/ }))
}

it('create a chapter, add words by hand, edit and delete them', async () => {
  const user = userEvent.setup()
  openApp()
  await user.type(await screen.findByLabelText('New chapter'), 'Travel')
  await user.click(screen.getByRole('button', { name: 'Create chapter' }))

  // On the words page of the new chapter.
  expect(await screen.findByRole('button', { name: 'Add word' })).toBeDisabled()
  expect(screen.getByRole('heading', { name: 'Travel' })).toBeInTheDocument()
  for (const [en, he] of WORDS) {
    await user.type(screen.getByLabelText('English word or phrase'), en)
    await user.type(screen.getByLabelText('Hebrew translation or meaning'), he)
    await user.click(screen.getByRole('button', { name: 'Add word' }))
    expect(await screen.findByText(en)).toBeInTheDocument()
  }
  expect(screen.getByText('3 words')).toBeInTheDocument()
  expect(screen.getByText('מסויג')).toHaveAttribute('dir', 'rtl')

  await user.click(screen.getByRole('button', { name: 'Edit give up' }))
  const en = screen.getByLabelText('English')
  await user.clear(en)
  await user.type(en, 'give up on')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('give up on')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Delete reluctant' }))
  await user.click(screen.getByRole('button', { name: 'Delete word' }))
  expect(await screen.findByText('2 words')).toBeInTheDocument()
  expect(screen.queryByText('reluctant')).not.toBeInTheDocument()
  expect((await getBook(repos)).chapters[0]!.entries.map((e) => e.en)).toEqual(['give up on', 'trade-off'])
})

it('practice Hebrew → English in rounds, and come back to the exact card after leaving in the middle of a repeat round', async () => {
  const user = userEvent.setup()
  await chapterWithWords()
  const view = openApp()

  await user.click(await screen.findByRole('button', { name: /Hebrew → English/ }))
  // Round 1: every card, Hebrew first.
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
  expect(screen.getByText('מסויג')).toBeInTheDocument()
  expect(screen.queryByText('reluctant')).not.toBeInTheDocument()
  await flip(user)
  expect(screen.getByText('reluctant')).toBeInTheDocument() // the translation appears on tapping
  await user.click(screen.getByRole('button', { name: /Knew it/ }))

  expect(await screen.findByText('Round 1, card 2 of 3')).toBeInTheDocument()
  await mark(user, false) // give up: not known
  await mark(user, false) // trade-off: not known

  // The next round opens by itself with only the two missed cards; the known one is out.
  expect(await screen.findByText('Round 2, card 1 of 2')).toBeInTheDocument()
  expect(screen.getByText('לוותר')).toBeInTheDocument()
  await mark(user, false) // give up again: not known

  expect(await screen.findByText('Round 2, card 2 of 2')).toBeInTheDocument()
  expect(screen.getByText('פשרה')).toBeInTheDocument()

  // Leave in the middle of the repeat round (here: close the page) and open the app again.
  view.unmount()
  openApp()
  expect(await screen.findByText('In progress: round 2, card 2 of 2')).toBeInTheDocument()
  expect(screen.getByText('Practice', { selector: 'span' })).toBeInTheDocument() // the other direction has nothing open
  await user.click(screen.getByRole('button', { name: /Hebrew → English/ }))
  expect(screen.getByText(/You stopped in the middle of round 2, at card 2 of 2/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Continue from where I stopped' }))

  // Exactly where it stopped: same round, same card, answer hidden again.
  expect(await screen.findByText('Round 2, card 2 of 2')).toBeInTheDocument()
  expect(screen.getByText('פשרה')).toBeInTheDocument()
  expect(screen.queryByText('trade-off')).not.toBeInTheDocument()
  await mark(user, true)

  // Round 3 holds the one card missed in round 2.
  expect(await screen.findByText('Round 3, card 1 of 1')).toBeInTheDocument()
  expect(screen.getByText('לוותר')).toBeInTheDocument()
  await mark(user, true)

  const done = await screen.findByRole('status')
  expect(within(done).getByText(/Done!/)).toBeInTheDocument()
  expect(within(done).getByText(/after 3 rounds/)).toBeInTheDocument()
  await user.click(within(done).getByRole('button', { name: 'Start a new practice' }))
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
})

it('English → Hebrew has its own progress, and an open practice can be restarted', async () => {
  const user = userEvent.setup()
  const id = await chapterWithWords()
  const view = openApp()

  await user.click(await screen.findByRole('button', { name: /Hebrew → English/ }))
  await mark(user, true)
  await mark(user, false)
  expect(await screen.findByText('Round 1, card 3 of 3')).toBeInTheDocument()
  view.unmount()

  // The other direction starts from the beginning, English first.
  const view2 = openApp()
  await user.click(await screen.findByRole('button', { name: /English → Hebrew/ }))
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
  expect(screen.getByText('reluctant')).toBeInTheDocument()
  await mark(user, true)
  expect(await screen.findByText('Round 1, card 2 of 3')).toBeInTheDocument()
  view2.unmount()

  // Both are saved separately.
  const progress = await getProgress(repos)
  expect(progress[`${id}|he-en`]).toMatchObject({ round: 1, index: 2, missed: ['' + (await getBook(repos)).chapters[0]!.entries[1]!.id] })
  expect(progress[`${id}|en-he`]).toMatchObject({ round: 1, index: 1, missed: [] })

  // Choosing the first one again: continue, or start over.
  openApp()
  await user.click(await screen.findByRole('button', { name: /Hebrew → English/ }))
  expect(screen.getByText(/round 1, at card 3 of 3/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Start over' }))
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
  expect(screen.getByText('מסויג')).toBeInTheDocument()
  expect((await getProgress(repos))[`${id}|en-he`]).toMatchObject({ index: 1 }) // the other direction is untouched
})

it('the keyboard works: Space shows the translation, 1 = didn\'t know, 2 = knew it', async () => {
  const user = userEvent.setup()
  const id = await chapterWithWords()
  openApp(`/vocab/${id}/practice/he-en`)
  await user.click(await screen.findByRole('button', { name: 'Start' }))
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
  await user.keyboard(' ')
  expect(screen.getByText('reluctant')).toBeInTheDocument()
  await user.keyboard('1')
  expect(await screen.findByText('Round 1, card 2 of 3')).toBeInTheDocument()
  await user.keyboard(' 2')
  expect(await screen.findByText('Round 1, card 3 of 3')).toBeInTheDocument()
})

it('deleting a chapter asks first, and removes its words and progress', async () => {
  const user = userEvent.setup()
  const id = await chapterWithWords()
  openApp()
  await user.click(await screen.findByRole('button', { name: /Hebrew → English/ }))
  await mark(user, true)
  await user.click(await screen.findByRole('link', { name: '← Chapters' }))

  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  expect(screen.getByText(/cannot be undone/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect((await getBook(repos)).chapters).toHaveLength(1)

  await user.click(screen.getByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Delete chapter' }))
  expect(await screen.findByText('No chapters yet.')).toBeInTheDocument()
  expect((await getBook(repos)).chapters).toEqual([])
  expect(Object.keys(await getProgress(repos)).filter((k) => k.startsWith(id))).toEqual([])
})

it('both records are in backups; only the chapters sync', async () => {
  await chapterWithWords()
  const keys = (await repos.meta.all()).map((m) => m.key)
  expect(keys).toContain(META.vocabBook)
  const { SYNCED_META } = await import('../data/dexie')
  expect(SYNCED_META.has(META.vocabBook)).toBe(true)
  expect(SYNCED_META.has(META.vocabProgress)).toBe(false)
})

it('typing the next word right after Enter never joins the previous one', async () => {
  const user = userEvent.setup({ delay: null })
  const id = (await createChapter(repos, 'Fast'))!
  openApp(`/vocab/${id}`)
  const en = await screen.findByLabelText('English word or phrase')
  const he = screen.getByLabelText('Hebrew translation or meaning')
  await user.type(en, 'one')
  await user.type(he, 'אחד{Enter}')
  // No waiting: the next word is typed at once.
  await user.type(en, 'two')
  await user.type(he, 'שניים{Enter}')
  await screen.findByText('2 words')
  expect((await getBook(repos)).chapters[0]!.entries.map((e) => [e.en, e.he])).toEqual([
    ['one', 'אחד'],
    ['two', 'שניים'],
  ])
})
