import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { db, repos } from '../data'
import { initialize } from '../data/services'
import { addEntries, addEntry, createChapter, getBook } from '../data/vocab'
import { parseBulk } from '../domain/vocabBook'
import { VocabPractice } from './screens/VocabPractice'
import { Vocab } from './screens/Vocab'
import { VocabWords } from './screens/VocabWords'

beforeEach(async () => {
  await db.delete()
  await db.open()
  await initialize(repos)
})

function openApp(path: string) {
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

const paste = (text: string) => fireEvent.change(screen.getByLabelText('Pasted list'), { target: { value: text } })
const openBulk = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: 'Bulk import' }))

const LIST = `figure out - להבין או למצוא פתרון
run into - להיתקל במקרה

self-confidence - ביטחון עצמי`

it('pastes a list, shows how many cards will be added, and saves them all in the open chapter', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Phrasal verbs'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  expect(screen.getByLabelText('Pasted list')).toHaveFocus()
  expect(screen.queryByRole('status', { name: '' })).not.toBeInTheDocument()

  paste(LIST)
  expect(await screen.findByText(/cards will be added/)).toHaveTextContent('3 cards will be added')
  await user.click(screen.getByRole('button', { name: 'Import' }))

  expect(await screen.findByText('Imported 3 cards.')).toBeInTheDocument()
  expect(await screen.findByText('3 words')).toBeInTheDocument()
  expect(screen.getByText('self-confidence')).toBeInTheDocument() // kept whole
  expect((await getBook(repos)).chapters[0]!.entries.map((e) => [e.en, e.he])).toEqual([
    ['figure out', 'להבין או למצוא פתרון'],
    ['run into', 'להיתקל במקרה'],
    ['self-confidence', 'ביטחון עצמי'],
  ])
})

it('lines in the wrong format are listed by number, the text stays, and nothing is saved until they are fixed', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Mixed'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  const text = 'give up - לוותר\n\nno separator\nkeep on -\nlook up - לחפש'
  paste(text)

  expect(await screen.findByText(/in the wrong format/)).toHaveTextContent('Lines in the wrong format: 3, 4.')
  expect(screen.getByText(/will be added/)).toHaveTextContent('2 cards will be added')
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  expect(screen.getByLabelText('Pasted list')).toHaveValue(text) // kept for fixing
  expect((await getBook(repos)).chapters[0]!.entries).toEqual([])

  paste('give up - לוותר\n\nno separator - ללא מפריד\nkeep on - להמשיך\nlook up - לחפש')
  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('4 cards will be added'))
  expect(screen.queryByText(/in the wrong format/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 4 cards.')).toBeInTheDocument()
})

it('skips pairs already in this chapter, in another chapter, or listed twice, and says how many', async () => {
  const user = userEvent.setup()
  const other = (await createChapter(repos, 'Other'))!
  await addEntry(repos, other, 'run into', 'להיתקל במקרה')
  const id = (await createChapter(repos, 'Here'))!
  await addEntry(repos, id, 'figure out', 'להבין או למצוא פתרון')
  openApp(`/vocab/${id}`)
  await openBulk(user)
  paste(`${LIST}\nself-confidence - ביטחון עצמי\nkeep on - להמשיך`)

  expect(await screen.findByText(/will be added/)).toHaveTextContent('2 cards will be added · skipped 3 duplicate pairs')
  expect(screen.getByText('1 already in this chapter')).toBeInTheDocument()
  expect(screen.getByText('1 already in another chapter')).toBeInTheDocument()
  expect(screen.getByText('1 listed more than once (kept once)')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 2 cards.')).toBeInTheDocument()

  // Importing the same list again adds nothing, and the button is off.
  await openBulk(user)
  paste(LIST)
  expect(await screen.findByText(/will be added/)).toHaveTextContent('0 cards will be added')
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  const all = (await getBook(repos)).chapters.flatMap((c) => c.entries).map((e) => `${e.en}|${e.he}`)
  expect(new Set(all).size).toBe(all.length)
})

it('adding one word by hand also refuses a pair that exists in any chapter', async () => {
  const user = userEvent.setup()
  const other = (await createChapter(repos, 'Other'))!
  await addEntry(repos, other, 'give up', 'לוותר')
  const id = (await createChapter(repos, 'Here'))!
  openApp(`/vocab/${id}`)
  await user.type(await screen.findByLabelText('English word or phrase'), 'Give  up')
  await user.type(screen.getByLabelText('Hebrew translation or meaning'), 'לוותר{Enter}')
  expect(await screen.findByText(/already in “Other”/)).toBeInTheDocument()
  expect((await getBook(repos)).chapters.find((c) => c.id === id)!.entries).toEqual([])
  // What was typed stays, so it can be changed.
  expect(screen.getByLabelText('English word or phrase')).toHaveValue('Give  up')
})

it('a large list (2,000 lines) previews and saves in one go', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Big'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  const big = Array.from({ length: 2000 }, (_, i) => `word number ${i} - מילה מספר ${i}`).join('\n')
  paste(big + '\nbad line')
  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('2000 cards will be added'), { timeout: 5000 })
  expect(screen.getByText(/Line in the wrong format/)).toHaveTextContent('2001')
  paste(big)
  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('2000 cards will be added'), { timeout: 5000 })
  expect(screen.queryByText(/in the wrong format/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 2000 cards.', undefined, { timeout: 5000 })).toBeInTheDocument()
  expect((await getBook(repos)).chapters[0]!.entries).toHaveLength(2000)
})

it('the imported cards can be practiced in both directions', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Phrasal verbs'))!
  const { pairs } = parseBulk(LIST)
  await addEntries(repos, id, pairs)
  const view = openApp('/vocab')

  await user.click(await screen.findByRole('button', { name: /Hebrew → English/ }))
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
  expect(screen.getByText('להבין או למצוא פתרון')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Card/ }))
  expect(screen.getByText('figure out')).toBeInTheDocument()
  view.unmount()

  openApp('/vocab')
  await user.click(await screen.findByRole('button', { name: /English → Hebrew/ }))
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
  expect(screen.getByText('figure out')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Card/ }))
  expect(screen.getByText('להבין או למצוא פתרון')).toBeInTheDocument()
})
