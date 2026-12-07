# Billnote

Invoicing for freelancers. Open it and start: no sign-up is needed (each visitor gets a guest account kept in their browser, and can save it as a real account with email and password at any time without losing anything). Describe the job in plain Thai or English (client, work, price), and Billnote turns it into a proper invoice with your logo, stamp, signature and payment details. You can also write invoices by hand, keep notes of finished jobs, track what is paid, and print or save any invoice as an A4 PDF. Works on phones.

## How it is built

- **Frontend:** React + Vite, in `src/`. Hash routes, one stylesheet (`src/styles.css`).
- **API:** Express, in `server/app.mjs`. On Vercel it runs as one serverless function (`api/index.mjs`); locally `server/index.mjs` serves the API and the built frontend.
- **Database:** Postgres. In production, set `DATABASE_URL` (Neon via the Vercel Marketplace). Without it, an embedded PGlite database is created in `.data/pglite`, so local development needs no setup.
- **AI:** `server/ai.mjs`. Providers in order: Vercel AI Gateway (automatic on Vercel, or `AI_GATEWAY_API_KEY`), OpenAI (`OPENAI_API_KEY`), Ollama (`OLLAMA_MODEL`). If none answers, a built-in Thai/English text reader drafts the invoice. Every model answer is checked against the original text before it is saved.

## Run locally

Node.js 22 or later.

```sh
npm ci
npm run build
npm start        # http://127.0.0.1:4318
npm test         # API tests on an in-memory database
```

## Deploy to Vercel

1. Import the GitHub repository in Vercel (framework: Vite, settings come from `vercel.json`).
2. Add a Neon Postgres database from the project's **Storage** tab. This sets `DATABASE_URL`.
3. Deploy. AI Gateway authenticates automatically on Vercel. To pick a model, set `AI_MODEL` (default `openai/gpt-4.1-mini`).
