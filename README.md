# Fluency Lab

A personal, offline-first spaced-repetition app for spoken English. Paste the Study Package from a voice
session with an AI coach, drill it before the next session, and keep it long term with FSRS scheduling.
Everything lives in your browser (IndexedDB) and works offline. An account is optional: sign in with
email and password to sync between devices (Supabase); without one the app is local-only.

## Run it

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173/fluency-lab/
npm run build      # production build in dist/
npm test           # unit + component tests (Vitest)
npm run test:e2e   # end-to-end test (Playwright, uses the installed Microsoft Edge)
npm run check      # lint + typecheck + unit tests
```

## Daily use

1. **Add → Paste a package.** Paste the coach's package (or open a .txt / .json file). Fix flagged lines in the
   preview, choose what to do with duplicates, press **Confirm and save**. **Copy import template** gives you a
   blank block to hand to the coach.
2. **Home → Drill this package** before your next voice session. Every item of the package loops until you
   answer it correctly twice in a row ("X/Y ready"). Drills ignore the daily limits.
3. **Home → Start session** every day: due reviews first, then new cards (25/day by default).
4. **Tense Lab** for the 12 tenses: click a cell to drill one tense, or pick 2–3 for a contrast drill.
5. **Quiz**, **Weak spots**, **Speak** and **Stats** when you want to test yourself or see where you stand.

### Exercises and levels

Each item is one card. FSRS decides *when* it comes back; the item's **level** decides *what* you're asked:

| Level | Idea | @vocab | @fix | @tense | @natural | @sentence | @cloze |
|---|---|---|---|---|---|---|---|
| L1 | recognize | flashcard (word + its example → meaning) | choose the correct version | choose the form | choose the more natural one | English → meaning | choose (with `dist:`) |
| L2 | guided | meaning → choose the word | spot the wrong part | fill the verb | fill the key phrase | Hebrew → English, first letters given | gap with hint |
| L3 | free production | meaning → type the word | correct your sentence | rewrite with the right tense | upgrade your version | Hebrew → English | gap, no hint |
| L4 | transfer / spot | your own sentence (self-check) | same rule, new sentence; or find the mistake | same tense, new sentence; or find the mistake | find the unnatural one | say it aloud (speech) | gap, no hint |
| L5 | no support | Hebrew → word | Hebrew → sentence | Hebrew → sentence | situation → say it | situation → say it | Hebrew → sentence |

- Up a level after 2 clean answers in a row, down after 2 mistakes in a row. A mistake brings the item back soon (FSRS).
- After 7+ days away, the first exercise is a recall (produce the answer), whatever the level.
- Items with the same `pattern:` (or tense, or rule) come one after another in a session.
- If an exercise needs data the item doesn't have (`he:`, `prompt:`, `also:`…), the nearest level that works is used.
- Typed answers forgive small typos (and say so), never a grammar change or the word the exercise is about.
  The answer and the rule are shown after every attempt.

### Vocabulary cards

**Vocabulary cards** (in the menu) are Quizlet-style flashcards, separate from the scheduled items above. Make a chapter, add English words or phrases with their Hebrew by hand (edit and delete any time), then pick a chapter and a direction (Hebrew → English or English → Hebrew).

- One card at a time: tap it (or `Space`) to see the translation, then **Knew it** (`2`) or **Didn't know** (`1`).
- Round 1 shows every card. Each next round opens by itself with only the cards you marked *Didn't know* in the round before; a card you knew is out. It ends when a whole round is known.
- A **🔊 speaker** button pronounces the English phrase (the voice and speed from Settings → Speech). On the card it shows wherever the English is visible: always in English → Hebrew, and only after turning the card in Hebrew → English, so it never gives the answer away; `R` does the same. Every word in a chapter's list has one too. It is hidden if the browser has no English voice.
- Progress is saved on every answer, per chapter and per direction: leave, refresh or close the app and continue from the same card, even in a repeat round. Choosing a practice you left open asks: continue or start over.
- **Bulk import** (next to *Add word*): paste a whole list of `English - Hebrew` pairs (a dash with a space on each side, so `self-confidence` and `רב-תחומי` stay whole). Either one pair per line, or the whole list in one long line with no line breaks: the switch from Hebrew back to English marks where the next pair starts, so `Ambition - שאפתנות Self-discipline - משמעת עצמית` is 2 cards. Both layouts can be mixed; blank lines are ignored. Before saving it shows how many cards will be added and skips pairs that already exist in this chapter, in any other chapter, or appear twice in the list. Where the split is a guess (for example the Hebrew has English letters in it, or a number sits between two pairs) that stretch of text is highlighted with both sides editable, and each such pair has to be confirmed or corrected (or *Confirm all as shown*) before you can import. Lines in the wrong format are listed by number and nothing is saved until you fix them; your text stays in the box.
- Chapters and words sync between devices and are in backups; where you stopped stays on the device (and is in backups).

### Keys

| Key | In a session |
|---|---|
| `Enter` | check the answer, then accept the suggested grade |
| `Space` | reveal a flip card |
| `1`–`4` | grade (Again / Hard / Good / Easy), or pick a multiple-choice option before the reveal |
| `R` | play the audio again |
| `Z` or `Ctrl+Z` | undo the last review |
| `E` / `S` | edit the note / suspend the card |
| `?` | all shortcuts |

## Import format

One item per line, segments separated by ` | `. Blank lines and `//` comments are ignored.

```
# Package: 2026-10-19 – Economics debate
@vocab reluctant | unwilling and hesitant | He was reluctant to commit. | he: מסויג | pos: adj | #adjectives
@sentence The trade-off isn't as clear-cut as it looks. | he: … | #natural-phrasing
@fix I very agree with you. => I completely agree with you. | rule: "very" cannot modify a verb | he: אני מסכים איתך לגמרי. | pattern: very + verb | also: I very like it. => I really like it. | #adverbs
@natural I think this solution is very good. => I think this approach makes a lot of sense. | note: … | #natural-phrasing
@tense I {{have been working::work}} here for five years. | tense: present-perfect-continuous | why: ongoing action up to now | #tenses
@cloze The central bank {{raised//put up::raise}} rates last week. | dist: rose; has risen | #economics
```

- `@vocab term | definition | example…`: further un-keyed segments are more examples.
- Keyed segments: `he:` `pos:` `rule:` `note:` `tense:` `why:` `coll:` (collocations, `;`-separated).
- Optional on any item (old blocks without them still work):
  - `he:` Hebrew meaning (enables Hebrew → English exercises)
  - `prompt:` a situation where you'd say it (enables "what would you say?")
  - `rule:` a one-line rule (required on `@fix`, optional elsewhere; shown after every answer)
  - `dist:` wrong options for multiple choice, `;`-separated
  - `also:` another sentence with the same point: `wrong => right` on `@fix`, a `{{answer::verb}}` sentence on `@tense`.
    Repeat `also:` or separate with `;`.
  - `pattern:` a name for the mistake (saved as the tag `pattern:<name>`): items that share it are practiced together
  - `#spelling` on a `@vocab` line: write the word exactly (otherwise typos are forgiven)
- Tense names: "present perfect continuous", "present-perfect-continuous", "Present Perfect Progressive"… all work.
- `#tags` are saved lowercase and hyphenated; tense names become `tense:<name>`.
- Cloze: `{{answer}}`, `{{answer::hint}}`, alternatives `{{a//b}}`. Only marked words are ever blanked; several
  blanks in one `@cloze` line take turns.
  On `@tense` lines put the base verb as the hint: `{{have been working::work}}`.
- `->` works like `=>`; curly quotes are straightened.
- JSON: an array of objects with the same field names (`type`, `term`, `definition`, `examples`, `he`, `pos`,
  `collocations`, `notes`, `text`, `wrong`, `right`, `rule`, `mine`, `natural`, `note`, `sentence`, `tense`,
  `why`, `tags`, plus `prompt`, `distractors`, `also` and `pattern`), or `{ "package": "…", "items": [ … ] }`.

The in-app **Format reference** page (Add → Format reference) has the same information.

## Backup

Settings → Backup → **Export backup** saves everything (notes, cards, review history, packages, quizzes,
settings, cheat-sheet edits) as one JSON file; in Chrome/Edge you choose where to save it. **Restore from file**
validates the file, shows what is in it, then merges or replaces (replace asks for confirmation). Home shows a
reminder after 7 days without a backup.

Data belongs to one browser on one device and one web address. To move it (e.g. laptop → phone), export on one
and restore on the other.

## Sync between devices (optional)

**Settings → Sync between devices**: on the first device choose **Create account** (email + a password of 8+
characters); on every other device, including the installed phone app, use **Sign in** with the same email and
password. No email is involved, so it works the same in the browser and in the installed app (which has its own
storage). **Change password** is under the same section once signed in.

Forgot the password? **Sign in → Forgot password?** emails a reset link (Supabase's standard email). Open the link
on the *same* device and in the *same* browser or app where you asked for it (easiest: do it on the laptop); it
opens Fluency Lab with "Choose a new password". If that's ever impossible, nothing is lost: every device keeps a
full copy, so you can create a new account and sign in to it, and the data is merged into it.

- The device's own database stays the source of truth; sync copies changes both ways in the background: on
  start, when the connection returns, when the app comes back to the foreground, after every session and quiz,
  ~20 s after other changes, and every 5 minutes. **Sync now** forces it. The badge shows Synced / Syncing… /
  Offline / Sync error / Local only.
- Conflicts: notes, packages and settings keep the most recent edit; a card keeps the state with the most recent
  review; review history and quiz results are only ever added (an undo removes the one review). Deleting moves
  things to Trash on every device; nothing is hard-deleted in the cloud.
- The first sign-in on a device **merges**: if the device and the account both have data, you get both.
- Signing out keeps everything on the device; changes made while signed out upload at the next sign-in.
- JSON backups still work exactly as before and are independent of sync.

### Supabase setup (one time)

1. **SQL Editor → New query**, paste [`supabase/schema.sql`](supabase/schema.sql), **Run**. It creates the six
   tables (`notes`, `cards`, `review_logs`, `packages`, `quiz_results`, `settings`) with Row Level Security:
   each user can read and write only their own rows, anonymous visitors nothing, and rows can't be hard-deleted.
2. **Authentication → Sign In / Providers → Email**: keep **Enable Email provider** on, turn **Confirm email** off,
   leave **Secure password change** off, **Save**. (No email templates need changing: the free plan can't, and
   password sign-in doesn't send email.)
3. **Authentication → URL Configuration**: Site URL `https://amittuchman.github.io/fluency-lab/`; redirect URLs
   `https://amittuchman.github.io/fluency-lab/**`, `http://localhost:5173/**`, `http://localhost:4173/**`
   (used only by the password-reset link).
4. Recommended, after you have created your account: **Authentication → Sign In / Providers**, turn off
   **Allow new users to sign up**, **Save**. Signing in keeps working; nobody else can create accounts.
   (Without email confirmation anyone could otherwise register an account. They could never see your data,
   because Row Level Security limits each account to its own rows.)

The app uses only the project URL and the **publishable** key (`src/sync/config.ts`, overridable with
`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`). These are public by design; Row Level Security protects
the data. Never put a secret or service-role key in the app or the repo.

## Deploy to GitHub Pages (use it on your phone)

The repository includes `.github/workflows/deploy.yml`, which builds and publishes the app on every push to `main`.

1. Create an empty repository on github.com (e.g. `fluency-lab`). Private repositories need a paid plan for
   Pages; a public repository is fine because your data never leaves your browser.
2. In this folder:
   ```bash
   git remote add origin https://github.com/<your-user>/fluency-lab.git
   git push -u origin main
   ```
3. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Open the **Actions** tab and wait for "Deploy to GitHub Pages" to finish (re-run it once if it ran before
   step 3). The site is at `https://<your-user>.github.io/fluency-lab/`.
5. On the phone, open that address once while online, then install it: **Android Chrome:** menu → *Add to
   Home screen / Install app*. **iPhone Safari:** Share → *Add to Home Screen*. After that it works offline.
6. Move your data: sign in to sync on both devices (above), or laptop **Settings → Export backup**, send the
   file to the phone, phone **Settings → Restore from file**.

Other static hosts work too (build command `npm run build`, output `dist`): **Netlify** (new site from the
repo) or **Vercel** (framework preset "Vite"). The build is configured for the `/fluency-lab/` sub-path
(`base` in `vite.config.ts`); set it to `'/'` for a domain root. Hash routing means no rewrite rules are needed.

## Project docs

- [PLAN.md](PLAN.md): architecture, data model, phases.
- [DECISIONS.md](DECISIONS.md): non-obvious choices and why.
