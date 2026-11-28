# Replica

Paper recommendations for full-stack engineering — **papers you can replicate and build on**.

You pick subjects and interests; Replica scrapes papers and ranks them with a real
content-based retrieval algorithm, then (when an LLM key is configured) turns each
top paper into three concrete build directions: **replicate**, **optimize**, and **vary**.

## The idea

Reading a paper teaches you the mechanism. Building it teaches you the bottleneck.
Breaking it teaches you the design space. So every recommendation is framed three ways:

- **Replicate** — reproduce the original result.
- **Optimize** — match the performance with *fewer* resources (less compute, less
  data, fewer machines, a smaller model).
- **Vary** — rebuild the same thing and observe *different* behaviors (ablate a
  component, swap a primitive, flip an assumption).

## How recommendation works

There is no curated database. Papers are fetched **on demand** by an internal agent
(`api/recommend.js`), only for the subjects the user is interested in.

1. **Scrape** — the agent maps each subject to arXiv categories and pulls the latest
   papers from the arXiv API (`export.arxiv.org/api/query`), parsing title, abstract,
   authors, and link.
2. **Rank** — a genuine **BM25** scoring function ranks the fetched papers against the
   user's interest profile (the chosen subjects + their free-text interests). BM25 is
   the classic probabilistic retrieval model behind search engines; it rewards terms
   that are frequent in a paper but rare across the fetched set.
3. **Enrich (optional)** — if `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` is set, the agent
   asks an LLM to write the replicate / optimize / vary directions for the top results.
   Without a key, papers are returned with their abstract and relevance score only.

The recommendation is therefore **content-based** (no collaborative data needed — it
works from the first user), and it re-ranks freshly-scraped papers every time, so the
results are always current.

## Architecture

- **Frontend** — static HTML/CSS/vanilla JS (`index.html`, `styles.css`, `app.js`).
  A small onboarding collects subjects + interests (stored in `localStorage`).
- **Backend** — one serverless function (`api/recommend.js`) that scrapes arXiv,
  runs BM25, and optionally calls an LLM.
- No database, no accounts.

## Data model (per paper)

```json
{
  "title": "…",
  "summary": "…",
  "authors": ["…"],
  "link": "https://arxiv.org/abs/…",
  "published": "2024-…",
  "score": 3.42,
  "directions": { "replicate": "…", "optimize": "…", "vary": "…" }
}
```

`score` is the BM25 relevance score; `directions` is present only when an LLM key is set.

## Run locally

```bash
cd paperlab
python3 -m http.server 8000        # frontend only (the /api route won't work)
```

To exercise the full flow locally, run the API through Vercel CLI:

```bash
vercel dev
```

## Deploy

Deploy the `paperlab/` directory to Vercel. Set `OPENAI_API_KEY` (or
`ANTHROPIC_API_KEY`) in the project environment to enable the LLM directions; without
it, the app still scrapes + ranks but shows no replicate/optimize/vary text.

## Extend

- **Add a subject** — add it to `SUBJECTS` in `app.js` and to `SUBJECT_QUERIES` in
  `api/recommend.js` (map it to one or more arXiv `cat:` categories).
- **Change the ranking** — swap the BM25 parameters (`k1`, `b`) or replace `bm25()`
  with TF-IDF cosine similarity or embeddings.
- **Change the LLM** — edit `addDirections()` in `api/recommend.js`.
