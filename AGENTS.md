# AGENTS.md — Development Guidelines

These rules apply to anyone building, reviewing, or handing off this project. Read this file together with `PRD.md` and the relevant assignment instructions. When something is unclear, check those sources before making a decision. Nothing here should override an explicit project requirement.

## 1. Project Constraints

- Build a web app for creating flashcard decks and reviewing them with the five-box Leitner method.
- Use **React** and **TypeScript**. Vite and pnpm are recommended, but keep the tools already in the repository unless there is a clear reason to change them.
- The app must remain fully **client-side**. Do not add a backend, server API, remote database, server-side authentication, or network dependency for core features.
- Store all persistent user data — decks, cards, review state, unfinished sessions, and settings — in the browser's `LocalStorage`.
- Follow the scope and implementation order in `PRD.md`. Required features come before optional extras.
- Before adding a dependency or service, check whether React, TypeScript, browser APIs, or CSS can already do the job.

## 2. Working Practices

- Before editing code, inspect the repository structure, existing files, `package.json`, scripts, `PRD.md`, and this file.
- Make focused, incremental changes. Avoid broad rewrites or architecture changes without a clear need.
- Keep domain logic, persistence, UI components, and shared utilities separate. Each module should have a clear responsibility.
- Follow the naming and folder conventions already used in the repository. Choose names that make each component, function, and variable's purpose clear.
- Validate required form fields. After trimming whitespace, deck names, questions, and answers must not be empty; deck names must also be unique.
- Ask for confirmation before deleting a deck. Deleting it must also remove its cards and related unfinished session.
- Keep the UI responsive and provide clear empty, error, and no-due-card states.
- Use animation only when it adds value. It must not slow down study flow or revealing an answer, and must respect `prefers-reduced-motion`.
- Avoid unnecessary dependencies, duplicated code, premature abstractions, and needless complexity.
- Be clear about incomplete, untested, or known-limited work. Never report a feature as finished unless it has been implemented and checked.

## 3. TypeScript

- Use precise types for domain models, function inputs and outputs, and application state. Define clear, maintainable `type` or `interface` contracts.
- Do not use `any` or `@ts-ignore`. Use `unknown` for untrusted input, including imported JSON and data read from `LocalStorage`, then validate it at runtime before use.
- Do not use type assertions (`as`) to bypass type checking or disguise invalid data. They are acceptable only in limited, justified cases after the type has been established, or for cases such as `as const`.
- Avoid non-null assertions (`!`). Handle possible `null` and `undefined` values explicitly.
- Use union types for restricted domain values, such as box numbers (`1 | 2 | 3 | 4 | 5`).
- TypeScript checks alone do not validate runtime data. Validate data at application boundaries.

## 4. Architecture and Leitner Rules

Keep Leitner rules independent of React and the UI. Put box transitions and review-date calculations in domain functions that are as pure and testable as possible.

The transition rules are:

| Current box | Correct answer | Wrong answer |
|---:|---:|---:|
| 1 | 2 | 1 |
| 2 | 3 | 1 |
| 3 | 4 | 1 |
| 4 | 5 | 1 |
| 5 | 5 | 1 |

Review intervals are based on the **new box**:

| New box | Next review |
|---:|---:|
| 1 | 1 day |
| 2 | 2 days |
| 3 | 4 days |
| 4 | 8 days |
| 5 | 16 days |

In test mode, use the same intervals in minutes. Test mode changes the time unit only; it must not change box transitions.

Additional rules:

- New cards start in box 1 and are due immediately.
- A correct answer advances a card by one box, except in box 5, where it stays. A wrong answer sends it back to box 1.
- Study sessions include only due or overdue cards, ordered by the oldest `nextReviewAt`.
- A card's answer must be applied only once, even when clicks and timer events happen close together. Centralize this protection so card state and session statistics cannot be updated twice.
- Keep responsibilities distinct: the UI handles display and user input, domain code handles Leitner decisions, and the storage layer handles persistence and data validation.
- Do not make domain logic depend directly on `window`, `document`, `localStorage`, or React. Handle environment-specific behavior in the appropriate layer.

### Cloze card identity

Each `[[...]]` blank is its own card and needs a stable identity.

- Give every blank a unique, persistent ID such as `blankId`. Do not derive it from its array position, answer text, or a hash of the text. Reordering or editing an answer must not automatically change its identity.
- Give each generated card its own ID and a reference to its `blankId`. Do not link blanks and cards only by array index or answer text.
- When editing Cloze text, match old and new blanks by structure and surrounding context, such as the text before and after each blank and their relative order. Preserve an ID whenever the match is reliable, including when the blank's answer is edited. Duplicate answers mean answer text alone is not enough.
- If a match is ambiguous, do not assign an old ID arbitrarily. Ask the user to resolve it, or clearly treat it as deleting the old blank and creating a new one, explaining that its review history will not carry over.
- A genuinely new blank gets a new ID and card, due immediately in box 1. Removing a blank removes only its corresponding card.
- Preserve the box and `nextReviewAt` of all blanks whose identity remains the same, as well as all regular cards in the deck. Editing one blank must not reset other review histories.
- Parse and validate the entire Cloze text before applying changes. Reject empty blanks, unmatched delimiters, or text with no valid blanks without partially changing existing cards.
- Update the source text, blank records, and corresponding cards as one consistent operation. Avoid partially applied changes if validation or persistence fails.

## 5. Data and LocalStorage

`LocalStorage` is the persistent source of truth for application data. Keep storage code separate from UI logic, and centralize storage keys, schema versions, and persisted data shapes.

- Persist meaningful changes to decks, cards, review state, sessions, and settings.
- Treat stored data as untrusted. Handle missing data, malformed JSON, incomplete objects, invalid types, out-of-range box numbers, duplicate IDs, and cards referencing missing decks without crashing.
- **Missing data is not the same as corrupted data.** Use empty initial state only when the storage key does not exist. If a key exists but parsing or validation fails, do not silently replace its contents with empty defaults.
- When data is corrupt, leave the raw value in the original storage key untouched. Do not automatically delete, repair, overwrite, or replace it. Startup effects and autosave must not write default state over the corrupted value.
- Show a clear recovery flow. At minimum, let the user:
  1. Export a backup of the raw stored content, even when it is not valid JSON.
  2. Preview any recoverable and invalid parts, then attempt partial recovery only after explicit confirmation.
  3. Clear the data or start fresh only after a clear warning and explicit confirmation.
- Do not guess missing data or silently discard invalid records. If safe partial recovery is not possible, preserve the raw backup and ask the user what to do. Validate recovered data before making it active, and keep the original raw version available.
- Until the user chooses how to handle corrupted data, do not write empty or partial data to the main key. Use a recovery or read-only state when needed, and disable actions that could accidentally destroy data.
- Handle `LocalStorage` read/write failures, including unavailable storage and quota errors. Do not claim a save succeeded unless it did; tell the user when changes have not been persisted.
- Validate an entire imported JSON file before changing current data. Invalid files must leave existing data untouched. Apply valid imports only after user confirmation and, where possible, as one atomic operation.
- Keep IDs unique and deck references valid. Cloze `blankId` values must also be unique, and each Cloze card must reference an existing matching blank.
- Deleting a deck must also delete its cards and related unfinished session.
- Search and filter results are derived views. Never replace the source card list in state or `LocalStorage` with a filtered list.
- Search must cover both questions and answers, be case-insensitive for English text, and work together with review-status filters.
- Persist unfinished-session state, including the current card and recorded answers, so the user can resume after a page reload. Allow only one unfinished session at a time.
- In timed mode, the current card's timer restarts at 15 seconds after a reload. Previously recorded answers must not be applied again.

## 6. React and Timer Guidelines

- Keep state as close as practical to the component or shared parent that needs it. Avoid unnecessary global state and multiple copies of the same source data.
- Separate core deck/card data from UI state such as search text, selected filters, and whether an answer is visible.
- Derive filtered or computed values from source state instead of storing duplicate versions.
- Update state immutably; do not mutate existing arrays or objects.
- Use `useEffect` for synchronization with external side effects, not for values that can be calculated from props or state.
- Clean up every timeout, interval, event listener, or subscription created by an effect. Clear or reset timers when the card changes, a session ends, or the component unmounts.
- Remove the exact browser listener that was registered, including listeners such as `visibilitychange`.
- The 15-second timer must remain reliable when the user switches browser tabs. Prevent races between timeout and user clicks so each card can receive at most one recorded answer.
- After a normal page reload, restart the current card's timer at 15 seconds. Do not leave old timers running or allow them to submit duplicate answers.
- Handle invalid input and empty states in the UI, and communicate the result of user actions clearly.

## 7. Testing

Test each feature at an appropriate level before calling it complete. Prefer unit tests for domain logic, independent of the UI.

At minimum, check:

- All correct and wrong answer transitions across the five boxes, including box 5 staying put on a correct answer, wrong answers returning to box 1, and intervals being calculated from the new box.
- Test-mode intervals of 1, 2, 4, 8, and 16 minutes without changing transition behavior.
- Storage with a missing key, valid data, malformed JSON, incomplete data, invalid box numbers, missing deck references, and invalid or duplicate Cloze IDs.
- Corrupted storage recovery: the app must not crash or overwrite the raw value; autosave must not replace it; backup/recovery/reset options must be shown; and no data may be deleted or replaced without confirmation.
- Storage write failures, making sure the UI does not report a successful save.
- Search and filters separately and together. Clearing a filter must not make cards disappear.
- Study sessions from start to finish, early exit, no due cards, reload and resume, and leaving unanswered cards unchanged.
- Timed sessions with timeout, the five-second warning, tab changes, reloads, card changes, and rapid or repeated clicks. Each card must be answered at most once.
- Cloze text with multiple and duplicate answers, empty or unmatched blanks, no blanks, adding/removing/reordering blanks, and editing an answer. Confirm that retained blanks keep their IDs and review history, while only new or deleted blanks create or remove cards. Compare `box` and `nextReviewAt` before and after edits for retained blanks and regular cards.
- Ambiguous Cloze matching: the app must not silently attach a blank to the wrong card or reset review history.
- JSON import with both valid and invalid files. An invalid file must not change current data.
- Responsive layout on desktop and mobile, including empty, error, and recovery states.
- Before code commits, run the repository's relevant tests, typecheck, and build scripts. If a required script is missing, state that clearly and use a valid alternative where possible. Check the actual command results; starting a command is not proof that it passed. Fix failures before committing or report any remaining blocker.

Never describe an untested or broken feature as complete.

## 8. Git and Commits

- Commit `PRD.md` and `AGENTS.md` before the main implementation. Keep a `README.md` in the repository.
- Make each commit represent one clear, reviewable change. Use short, descriptive messages; Conventional Commits are recommended, for example:
  - `docs: add project requirements and agent rules`
  - `feat: add deck and flashcard management`
  - `feat: implement Leitner review scheduling`
  - `fix: prevent duplicate timed answers`
  - `test: cover Leitner box transitions`
- Review the diff before committing. Do not include unrelated files, test data, build output, secrets, credentials, or local settings.
- Add `node_modules/`, `dist/`, logs, and local files such as `.env.local` to `.gitignore`.
- Commit source code, shared project configuration, `package.json`, and the package manager's lockfile.
- **Initial documentation-only commit:** If the first commit contains only documentation (such as `PRD.md`, `AGENTS.md`, and `README.md`) and no React/TypeScript code, `package.json`, or runnable project scripts yet, typecheck and build do not apply. Review the documents, run `git diff --check`, and inspect the staged diff for completeness and unintended files.
- **After the project skeleton exists,** run relevant tests, typecheck, and build before every commit containing code or executable project configuration. Do not apply the documentation-only exception to later or mixed commits.
- Keep commit history representative of the actual development process. Do not rewrite or squash it in a way that violates the assignment requirements.

## 9. AI Agent Responsibilities

- Read `PRD.md`, this file, and the relevant assignment requirements before suggesting or making changes.
- Use AI assistance for analysis, design review, identifying ambiguity, proposing solutions, and reviewing code. The developer remains responsible for technical decisions, running the project, and final quality.
- Do not assume generated code or recommendations are correct. The developer must review, understand, run, and test proposed changes.
- When a requirement is unclear, explain the ambiguity and its impact before proposing options. Do not silently change product behavior.
- Do not add a backend, cloud service, network dependency for core data, or move persistence away from `LocalStorage`.
- Do not change the five-box rules, review intervals, session behavior, or JSON import/export requirements to make implementation easier.
- Do not hide errors by weakening TypeScript, skipping tests, disabling checks, or bypassing the build.
- Do not infer that business logic or persistence works just because the UI looks right. Verify actual behavior and stored data.
- Before a commit, the developer must review the diff and run the relevant checks. The agent cannot take over the developer's responsibility for final approval.
- At handoff, report what changed, the important files, the tests actually run and their results, and any remaining issues or limitations.

## Final Rule

When making trade-offs, follow the explicit requirements in `PRD.md` and the assignment first. Prioritize simple, well-typed code, clear separation of domain logic and UI, safe `LocalStorage` handling, and testability over coding speed or out-of-scope features.
