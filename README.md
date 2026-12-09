# Snap & Split

**Scan it. Split it. Settle it.** A mobile-first PWA that splits restaurant and grocery bills: photograph the receipt, say who had what, share exact amounts.

## Run it
```
npm install
npm run build
npm start
```
Open http://localhost:8787 (landing page) or http://localhost:8787/app/ (the app). For development with hot reload: `npm run dev`, then http://localhost:5173/app/.

## Environment
Copy `.env.example` to `.env` and set **one** key:
- `GEMINI_API_KEY` (default provider, model `gemini-2.5-flash`), or
- `ANTHROPIC_API_KEY` (model `claude-opus-5-5`).

With no key the app runs in **demo mode**: a sample receipt and a rule-based assistant, both labelled in the UI.

## Structure
```
shared/    types, integer-cent split engine, the assistant's defined functions
server/    Express API: receipt parsing, assistant, retrieval, usage logging
src/       React + Tailwind PWA (8 screens)
landing/   one-page marketing site (served at /)
brand/     logo, icon, store screenshots, sounds
docs/      store listing (EN/HI/MR), brand kit, promo storyboard
tests/     split maths and assistant behaviour
AI_LOG.md, CREDITS_LOG.md   process log and token/credit log
```

## Checks
`npm test` (8 tests) · `npm run typecheck` · `npm run assets` (sounds + icons) · `node scripts/make-screenshots.mjs` (needs the server running)
