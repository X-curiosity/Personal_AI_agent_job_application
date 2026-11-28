# Report — how Replica was built

A paper-recommendation app for full-stack engineering and science. This document
explains everything that was implemented and why.

## 1. Purpose

The user is interested in several subjects (systems, ML, computational biology, …)
and wants papers they can **replicate** and **build on** — match a paper's
performance with fewer resources, or rebuild the same thing and observe different
behaviors. Replica fetches papers on demand from several sources and ranks them for
the user's profile.

## 2. Architecture

- **Frontend** — static `index.html` + `styles.css` + `app.js` (no framework).
  A terminal / ASCII-art aesthetic: monospace type, block-letter "REPLICA" banner,
  `$` prompts, boxed cards.
- **Backend** — one Vercel serverless function, `api/recommend.js`. No database:
  papers are fetched live per request and never stored.
- **No accounts** — preferences (subjects, GitHub handle, bio, interests) persist in
  `localStorage`.

## 3. The recommendation pipeline

`api/recommend.js` is the "internal agent". On each request it:

1. **Fetches papers from multiple sources** (parallel):
   - **arXiv** — `export.arxiv.org/api/query`, using `cat:` categories mapped per subject.
   - **Crossref** — `api.crossref.org/works`, catching Nature / IEEE / Springer / ACM / etc.
   - **PubMed** — NCBI E-utilities (`esearch` + `efetch`), used for biomedical subjects
     (Computational Biology).
   Results are deduplicated by title.
2. **Builds a persona** from the user's GitHub (via the public GitHub API):
   - profile bio keywords;
   - repository languages;
   - repository topics.
   This is combined with the chosen subjects, the free-text interests, and a pasted
   bio (used in place of a LinkedIn scrape — LinkedIn's ToS forbids scraping, so the
   user pastes their summary instead).
3. **Ranks with BM25** — the classic probabilistic retrieval model
   (`idf × tf·(k1+1) / (tf + k1·(1−b+b·dl/avgdl))`). Each paper's title + abstract is
   scored against the persona query; the top 15 are returned.
4. **Normalizes relevance to 1–10** — the top-ranked paper becomes 10 and the rest
   scale proportionally, so the UI can show "8/10" with a bar.

### Subject → source mapping

| Subject | Sources |
|---|---|
| Systems, Distributed Systems, Databases, ML, DL, NLP, Compilers, Networking, Security, Computational Chemistry, Computational Physics, Electronics, Firmware | arXiv + Crossref |
| Computational Biology | arXiv + Crossref + PubMed |

## 4. Features

- **Onboarding** — subject chips, GitHub username, pasted bio/skills, free-text interests.
- **Persona** — inferred from GitHub (languages, topics, bio) and shown as a keyword line.
- **Relevance score** — a 1–10 rating (with a visual bar) per paper.
- **Institution / lab tags** — each paper shows which university or lab is behind it
  (from Crossref affiliations and PubMed affiliations). arXiv does not expose
  affiliations in its API, so arXiv-only papers have no institution tag — a known gap.
- **Source badges** — each card shows where the paper came from (arXiv / Crossref / PubMed).
- **ASCII-art UI** — a terminal look: monospace, block-letter logo, `$` prompts, boxed
  cards, green/amber accents.

## 5. What is deliberately NOT done

- **No curated database** — papers are scraped on demand; nothing is stored server-side.
- **No Google Scholar / LinkedIn scraping** — both are against their ToS and bot-blocked.
  Crossref + arXiv + PubMed cover most of the same ground; LinkedIn is replaced by a
  pasted-bio field.
- **No collaborative filtering** — there is no user base, so the recommender is
  content-based (BM25). Collaborative signals can be added once users exist.
- **No LLM directions yet** — the earlier replicate/optimize/vary text was removed when
  the scope moved to a pure recommender; it can be re-added behind an LLM key if wanted.

## 6. Verification

- `node --check` on `app.js` and `api/recommend.js` — passed.
- Live arXiv query for every subject category — all return papers.
- End-to-end through `vercel dev` and the production URL — onboarding → fetch → ranked
  cards with relevance scores and source badges; zero console errors; responsive at
  390px width.

## 7. Deployment

Deployed to Vercel as project **`co-research-gpt`** → **https://co-research-gpt.vercel.app**.
SSO deployment protection was disabled so the app is public. Git auto-deploy is not
wired (the project was created via API); connect the repo in the Vercel dashboard to
enable push-triggered deploys.
