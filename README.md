# Leitner Box

## Introduction

Leitner Box is a browser-based flashcard application for organizing study material and reviewing it with the five-box Leitner spaced-repetition method. Cards move between boxes based on the learner's answers, helping prioritize material that needs more practice.

The application is built with React and TypeScript and runs entirely on the client. Decks, flashcards, review schedules, and relevant application state are stored locally in the browser using `LocalStorage`. No backend service or user account is required.

## Features

### Core features

- Create, view, edit, and delete decks and flashcards.
- Organize flashcards by deck and track each card's Leitner box and next review time.
- Study cards that are due, reveal their answers, and mark each response as correct or incorrect.
- Apply the five-box Leitner schedule, with review intervals of 1, 2, 4, 8, and 16 days.
- Resume an unfinished study session after reloading the page.
- Use a timed study mode with a 15-second limit per card.
- Create Cloze cards from text containing one or more `[[hidden parts]]`.
- Search cards by question or answer and filter them by review status.
- Import and export decks and flashcards as JSON files.
- Persist application data in `LocalStorage` and handle invalid stored data safely.

### Optional features

The following are bonus features and are separate from the required application functionality:

- Undo and redo the most recent answer in a regular study session.
- Take a written-answer quiz with automatic answer checking and a results summary.

## Technologies

- **React** — building the user interface with reusable components.
- **TypeScript** — defining application data types and checking code at compile time.
- **Vite** — local development server and production build tooling.
- **pnpm** — package management and dependency installation.
- **CSS** — application styling and responsive layouts.
- **Browser LocalStorage API** — persistent, client-side storage.

## Prerequisites

Before running the project, install:

- **Node.js:** an active LTS release compatible with the Vite version used by the project.
- **pnpm:** use the version declared in the `packageManager` field of `package.json`, when that field is present.
- **Git:** recommended for cloning the repository and managing changes.

You can check your installed versions with:

```bash
node --version
pnpm --version
git --version
```

If pnpm is not available and your Node.js installation includes Corepack, enable it with:

```bash
corepack enable
```

Then activate the pnpm version required by the project, if one is specified in `package.json`.

## Installation

Clone the repository and enter the project directory:

```bash
git clone <repository-url>
cd <repository-directory>
```

Install the project dependencies:

```bash
pnpm install
```

No backend server, database, API key, or environment file is required for the client-side application.

## Development

Start the Vite development server:

```bash
pnpm dev
```

Open the local URL printed in the terminal (Vite commonly uses `http://localhost:5173`). The development server supports hot module replacement, so most source changes appear in the browser without a manual restart.

To stop the server, press `Ctrl+C` in the terminal.

> Available commands are defined in `package.json`. If the project uses different script names, follow the scripts declared there.

## Production Build

Create an optimized production build:

```bash
pnpm build
```

Run the project's TypeScript check, when a `typecheck` script is defined:

```bash
pnpm typecheck
```

Preview the production build locally:

```bash
pnpm preview
```

Vite writes the production output to the `dist/` directory by default. The contents of this directory are generated build artifacts and should not be committed to Git.

## Project Structure

The repository is expected to contain the following top-level files and directories. The exact contents of `src/` may evolve during implementation.

```text
.
├── public/              # Static assets served as-is
├── src/                 # React application source code
│   ├── components/      # Reusable interface components
│   ├── pages/           # Application pages or views
│   ├── hooks/           # Reusable React hooks
│   ├── types/           # TypeScript type definitions
│   ├── utils/           # Small shared utilities
│   ├── App.tsx          # Root application component
│   └── main.tsx         # Application entry point
├── index.html           # Vite HTML entry point
├── package.json         # Project metadata and scripts
├── pnpm-lock.yaml       # Locked dependency versions
├── tsconfig.json        # TypeScript compiler configuration
├── vite.config.ts       # Vite configuration
├── PRD.md               # Product requirements
├── AGENTS.md            # Development and agent instructions
└── README.md            # Project setup and usage guide
```

All user study data is kept in the browser's `LocalStorage` for the current browser profile and application origin. It is not automatically synchronized between browsers or devices. Use the JSON export feature to create a portable backup before clearing browser data or moving to another device.
