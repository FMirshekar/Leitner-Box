# Product Requirements Document (PRD)

## Project: Leitner Flashcard App

## 1. Overview

Build a responsive web app for creating flashcard decks and reviewing cards with the five-box Leitner system.

The app should make spaced review simple: users create question-and-answer cards, review them when due, and move each card based on whether they remembered the answer.

Core features include deck and card management, study sessions, review tracking, search and filters, Cloze cards, and JSON backup/restore.

**Architecture constraint:** The app is fully client-side. All persistent data lives in the browser's `LocalStorage`. Core features must work without a backend, account, server, or network connection.

## 2. Suggested Tech Stack

- **React + TypeScript:** Component-based UI and strongly typed data models.
- **Vite:** Development server and production build.
- **pnpm:** Dependency management.
- **React Router:** Use only if separate routes are needed.
- **CSS and CSS Variables:** Responsive styling, with a consistent color palette and spacing/type scale.

Keep dependencies to a minimum. Simple CSS animations are enough; respect `prefers-reduced-motion`, and never let animation delay showing an answer or moving through a study session.

## 3. Data Model

Define the models with TypeScript `type` or `interface`. IDs must be unique, and each card belongs to a deck through `deckId`.

### Deck

- `id: string` — unique ID
- `name: string` — required and unique

A deck can contain zero or more cards. The deck list must show both total cards and cards currently due for review.

### Flashcard

- `id: string` — unique ID
- `deckId: string` — owning deck
- `question: string` — required
- `answer: string` — required
- `box: 1 | 2 | 3 | 4 | 5` — current Leitner box; new cards start in box 1
- `nextReviewAt: number` — next review time as a millisecond timestamp
- `type: "basic" | "cloze"`
- `cloze?: object` — source-text and matching deletion metadata for Cloze cards

A new card is due immediately: set `box` to `1` and `nextReviewAt` to its creation time.

### Study Session

Persist enough information to resume an unfinished session after a page refresh:

- Session ID and deck ID
- Status (active or completed)
- Review queue and current card ID
- Start time
- Recorded answers and whether each was correct
- Correct and incorrect answer counts

Only one unfinished session may exist at a time.

### Settings

Store local settings, including a test mode that changes review intervals from days to minutes.

## 4. Core Features

### 4.1 Deck and Card Management

**Decks**

- Create, view, edit, and delete decks.
- Reject blank or duplicate names.
- Show total and due-card counts in the deck list.
- Ask for confirmation before deleting a deck.
- Deleting a deck also deletes its cards and any unfinished session for that deck.

**Cards**

- Create, view, edit, and delete cards inside a deck.
- Trim leading/trailing whitespace and reject empty questions or answers.
- New cards start in box 1 and are immediately due.

### 4.2 Local Persistence

Automatically save decks, cards, review state, settings, and unfinished sessions to `LocalStorage` after every meaningful change, including edits, deletes, answers, box changes, and settings updates.

Data must survive page refreshes and browser restarts. On startup, validate the stored structure and ID relationships. Missing data should initialize the app with an empty state. Invalid or corrupted data must not crash the app, and the user should receive a clear message. Do not silently erase or reset corrupted data without the user's explicit action.

Use a clear, versioned storage format. Temporary UI state, such as search text and filters, must not replace the underlying data.

### 4.3 Leitner Review Rules

Keep the scheduling and box-transition logic separate from UI components. The rules are defined in [Section 5](#5-leitner-rules-and-scheduling).

### 4.4 Study Sessions

- Start a session with only due or overdue cards from the selected deck.
- Sort cards by `nextReviewAt`, oldest first.
- Show the question first; let the user reveal the answer.
- After revealing it, the user chooses **“Got it”** or **“Didn't get it.”**
- Save the result, update the card, and then show the next card.
- Show the session's total card count and live correct/incorrect counts.
- Do not include cards that are not due yet.
- If no cards are due, do not start a session; show when the next card is due.
- Allow the user to end a session early. Unanswered cards must remain unchanged.
- After a refresh, resume the unfinished session at the same card with previous answers intact.

At the end, show correct and incorrect counts, success rate, session duration, and how many cards changed boxes. In timed mode, also show how many cards timed out.

### 4.5 Timed Mode

Timed mode gives the user **15 seconds per card**.

- Start the countdown when the question appears.
- Show a visual warning during the final five seconds.
- If time runs out, record an incorrect answer and move to the next card.
- The timer must remain accurate when the browser tab is inactive.
- Prevent duplicate answers, including races between a timeout and a user click.
- After a page refresh, restart the current card's timer at 15 seconds.

### 4.6 Search, Filters, and JSON Backup

**Search and filters**

- Provide an “All Cards” view with search across both questions and answers.
- English search must be case-insensitive.
- Filter cards by due, not due, or all.
- Search and filters must work together.
- Derive filtered results from the source data; do not overwrite the main card list in state.

**JSON import/export**

- Export decks and cards as JSON and allow users to import a JSON backup.
- Validate the entire file before changing app data.
- Reject invalid files without changing any existing data.
- After user confirmation, a valid import replaces the current decks and cards.
- Ensure imported IDs are valid and card-to-deck relationships are intact.

### 4.7 Responsive UI

The main views are:

- Deck list
- Deck details and cards
- Study session
- All Cards
- Settings

Users must be able to move between these views. The UI should work on desktop and mobile, with clear empty, error, and loading states. During study, keep the flashcard as the visual focus.

### 4.8 Cloze Cards

Users can enter text with one or more hidden phrases marked using `[[` and `]]`. For example:

`The capital of Iran is [[Tehran]].`

Requirements:

- Each `[[...]]` phrase creates a separate flashcard.
- On each card, hide only its matching phrase; reveal it when the answer is shown.
- Each Cloze card has its own box and review time.
- When the source text is edited, create cards for newly added clozes and remove cards for deleted clozes.
- Preserve the box and review time of all unchanged Cloze cards.
- Reject text with no cloze, unmatched opening/closing markers, or an empty cloze.

## 5. Leitner Rules and Scheduling

### Box Movement

| Current box | Correct answer | Incorrect answer |
|---:|---:|---:|
| 1 | 2 | 1 |
| 2 | 3 | 1 |
| 3 | 4 | 1 |
| 4 | 5 | 1 |
| 5 | 5 | 1 |

A correct answer moves a card forward by one box, up to box 5. An incorrect answer sends it back to box 1.

### Review Intervals

| New box | Next review |
|---:|---:|
| 1 | 1 day |
| 2 | 2 days |
| 3 | 4 days |
| 4 | 8 days |
| 5 | 16 days |

Calculate the next review time using the **new** box. For example, a correct answer in box 2 moves the card to box 3, so it is due again in four days. An incorrect answer sends it to box 1, so it is due again in one day.

In test mode, use the same intervals in minutes: 1, 2, 4, 8, and 16. This setting changes timing only, not box movement.

### Implementation Notes

- Keep Leitner logic independent of the UI.
- Prefer pure, testable functions.
- A single answer must update a card and session statistics only once.
- Unanswered cards must not change their box or review time.
- New cards start in box 1 and are due immediately.

## 6. Required Delivery Scope

The following features are required for a complete submission, even though they are additions to the basic study flow:

- 15-second timed mode, including the final-five-second warning, timeout handling, and duplicate-answer protection.
- Cloze card generation and editing, while preserving review state for unchanged cards.
- JSON backup and restore, with full validation and safe handling of invalid files.

## 7. Acceptance Criteria

The app is complete when the following behavior is verified manually and/or with automated tests:

| Area | Acceptance criteria |
|---|---|
| Decks | Valid decks can be created and renamed; blank or duplicate names are rejected; changes persist after refresh. Deletion requires confirmation and removes related cards and unfinished sessions. |
| Cards | Cards can be created, viewed, edited, and deleted. Empty questions or answers are rejected. New cards start in box 1 and are immediately due. |
| Leitner logic | All 10 combinations (five boxes × two answer outcomes) follow the transition table. Review intervals use the new box and are correct in both normal and test modes. |
| Study flow | Only due cards are included, oldest first. The question appears before the answer, and the next card appears only after an answer is recorded. If no cards are due, show the next review time instead of starting a session. |
| Session summary | Early exit is supported and unanswered cards stay unchanged. Correct/incorrect counts, success rate, duration, and box changes are accurate. |
| Session recovery | Refreshing mid-session resumes at the current card with saved answers. Only one unfinished session can exist. |
| Timed mode | Each card starts at 15 seconds, warns during the final five seconds, and records only one incorrect answer on timeout. Tab changes do not break the timer. Refresh restarts the current card's timer. |
| Search and filters | Search covers questions and answers; English matching is case-insensitive; due-state filters combine with search without changing source data. |
| JSON | Exported data can be restored. Valid imports replace existing data only after confirmation. Invalid imports are rejected without modifying existing data. |
| Cloze | Each valid marker pair creates one card, only the matching phrase is hidden, and editing preserves review state for unchanged clozes. Invalid marker syntax is rejected. |
| Storage | Data survives refresh. Missing or corrupted storage is handled without a crash; corrupted data is not silently erased. |
| UI | Main views work on desktop and mobile and include appropriate empty and error states. |
| Code quality | `typecheck` and `build` pass. Use precise TypeScript types; avoid `any`, `@ts-ignore`, or unnecessary workarounds. |

### Final Test Scenarios

Before delivery, test at least these cases:

1. Create a deck and several cards, edit one, delete another, then refresh.
2. Complete a study session in test mode and verify box movement and review times.
3. Trigger a timeout and rapidly click the answer control to check for duplicate submissions.
4. Refresh during a session and confirm it resumes correctly.
5. Load the app with corrupted JSON in `LocalStorage`.
6. Import both a valid and an invalid JSON file.
7. Use search and filters at the same time.
8. Open the app at a mobile viewport width.
9. Run `typecheck` and `build` and confirm there are no errors.

## 8. Out of Scope

Unless approved as a future requirement, this version does not include:

- Backend, server APIs, or server-side databases
- Accounts, login, profiles, or authentication
- Cloud sync, multi-device access, or multi-user collaboration
- Native Android or iOS apps
- Push, email, or SMS review reminders
- Social features, online deck sharing, or a card marketplace
- Scheduling algorithms other than the five-box Leitner system defined here

## 9. Optional Bonus Features

These features are not required for the core submission.

### Undo / Redo

- In normal study sessions, support undoing and reapplying the most recent answer.
- Undo must restore the card and session statistics exactly.
- Recording a new answer after undo clears the previous redo history.
- Disable Undo/Redo in timed mode.
- Clear the history on refresh or when the session ends.

**Acceptance:** Undo restores the prior card and statistics; Redo reapplies the same change; a new answer clears redo history; the controls are unavailable in timed mode.

### Written Quiz with Automatic Checking

- Let users start a separate written quiz for a deck.
- Show each question and let the user type an answer before revealing the correct answer.
- Ignore leading and trailing whitespace when comparing answers.
- Show correct and incorrect totals at the end, plus each incorrect question, the user's answer, and the correct answer.
- This quiz must not change card boxes or review times.

**Acceptance:** Answers are compared after trimming outer whitespace, the final report includes incorrect-answer details, and no review state is changed.

## 10. Technical Handoff Notes

- Use Git. Each commit should represent one clear, traceable change; avoid vague messages such as `update` or `final`.
- Write and commit `PRD.md`, `README.md`, and `AGENTS.md` before main implementation begins.
- Add generated files and local configuration (such as `node_modules/`, `dist/`, logs, and `.env.local`) to `.gitignore`.
- Commit source code, shared project configuration, `package.json`, and the dependency lockfile.
- Submit a PDF report of no more than five pages. It should cover the data model and why it was chosen, how Leitner logic is separated from the UI, the workflow with the coding agent, and a few important errors and their fixes.
