import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

const ONE_LINE = 'Ambition - שאפתנות Self-discipline - משמעת עצמית Self-disciplined - בעל משמעת עצמית'

it('a list pasted as one line: 3 cards found, imported, and practiced in both directions', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Character'))!
  const view = openApp(`/vocab/${id}`)
  await openBulk(user)
  paste(ONE_LINE)
  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('3 cards will be added'))
  expect(screen.queryByLabelText('Segments to check')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 3 cards.')).toBeInTheDocument()
  expect((await getBook(repos)).chapters[0]!.entries.map((e) => [e.en, e.he])).toEqual([
    ['Ambition', 'שאפתנות'],
    ['Self-discipline', 'משמעת עצמית'],
    ['Self-disciplined', 'בעל משמעת עצמית'],
  ])
  view.unmount()

  openApp('/vocab')
  await user.click(await screen.findByRole('button', { name: /Hebrew → English/ }))
  expect(await screen.findByText('Round 1, card 1 of 3')).toBeInTheDocument()
  expect(screen.getByText('שאפתנות')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Card/ }))
  expect(screen.getByText('Ambition')).toBeInTheDocument()
})

it('one line per pair and one long line can be mixed in the same paste', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Mixed layouts'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  paste(`give up - לוותר\n${ONE_LINE}\n\nrun into - להיתקל`)
  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('5 cards will be added'))
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 5 cards.')).toBeInTheDocument()
})

it('an unclear boundary is marked and must be checked or fixed before importing', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Tech'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  // The Hebrew translation of "Word" has English letters in it, so where "Next" starts is a guess.
  paste('Word - מעבד Word מילים Next - הבא Plain - רגיל')
  const box = await screen.findByLabelText('Segments to check')
  expect(box).toHaveTextContent('Check 2 pairs before importing')
  expect(box).toHaveTextContent('מעבד Word מילים Next') // the stretch it looked at
  expect(screen.getByText(/will be added/)).toHaveTextContent('1 card will be added') // only the clear one counts for now
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()

  // The guess was wrong for the first pair: its English is "Word" and its Hebrew "מעבד Word מילים" (that is right),
  // and the second pair is "Next - הבא" (also right). Confirm one as is and correct the other.
  const buttons = within(box).getAllByRole('button', { name: 'Confirm' })
  expect(buttons).toHaveLength(2)
  await user.click(buttons[0]!)
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  const he = within(box).getByLabelText(/^Hebrew, line 1: הבא/)
  await user.clear(he)
  await user.type(he, 'הבא בתור')
  await user.click(within(box).getByRole('button', { name: 'Confirm' }))

  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('3 cards will be added'))
  expect(box).toHaveTextContent('All unclear segments checked.')
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 3 cards.')).toBeInTheDocument()
  expect((await getBook(repos)).chapters[0]!.entries.map((e) => [e.en, e.he])).toEqual([
    ['Word', 'מעבד Word מילים'],
    ['Next', 'הבא בתור'],
    ['Plain', 'רגיל'],
  ])
})

it('a pair with a side missing cannot be confirmed until it is filled in', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Gaps'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  paste('Alpha - אלף Beta - ב - ג Gamma - גמא')
  const box = await screen.findByLabelText('Segments to check')
  const confirms = within(box).getAllByRole('button', { name: 'Confirm' })
  expect(confirms[1]).toBeDisabled() // "" - ג: no English yet
  await user.type(within(box).getByLabelText('English, line 1:'), 'Charlie')
  expect(within(box).getAllByRole('button', { name: 'Confirm' })[1]).toBeEnabled()
})

it('a long list in one line (1,000 pairs) previews and imports', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Long line'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  paste(Array.from({ length: 1000 }, (_, i) => `term${i} - מונח${i}`).join(' '))
  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('1000 cards will be added'), { timeout: 5000 })
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 1000 cards.', undefined, { timeout: 5000 })).toBeInTheDocument()
})

it('"Confirm all as shown" accepts every guess that has both sides, and leaves incomplete ones to fix', async () => {
  const user = userEvent.setup()
  const id = (await createChapter(repos, 'Many unclear'))!
  openApp(`/vocab/${id}`)
  await openBulk(user)
  // Numbers as separate words after a translation: each boundary is a guess.
  paste(Array.from({ length: 40 }, (_, i) => `term ${i} - מונח ${i}`).join(' '))
  const box = await screen.findByLabelText('Segments to check')
  expect(box).toHaveTextContent('Check 40 pairs before importing')
  expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled()
  await user.click(within(box).getByRole('button', { name: 'Confirm all as shown' }))
  await waitFor(() => expect(screen.getByText(/will be added/)).toHaveTextContent('40 cards will be added'))
  expect(box).toHaveTextContent('All unclear segments checked.')
  await user.click(screen.getByRole('button', { name: 'Import' }))
  expect(await screen.findByText('Imported 40 cards.', undefined, { timeout: 5000 })).toBeInTheDocument()
})
