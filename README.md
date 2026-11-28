# Replica

Paper recommendations for full-stack engineering and science — papers you can **replicate** and **build on**.

You tell Replica what you're into (subjects, your GitHub, a short bio, and interests).
It fetches papers live from **arXiv, Crossref (Nature/IEEE/Springer/…), and PubMed**,
builds a persona from your GitHub profile, and ranks the papers for you with a real
recommendation algorithm (**BM25**), giving each one a **relevance score out of 10**
plus **tags for the university or lab** behind it.

## Features

- **Onboarding** — pick subjects (systems, ML, computational biology, chemistry, physics, electronics, firmware, …), add your GitHub, paste a bio/LinkedIn summary, and list interests.
- **Multi-source fetch** — arXiv + Crossref + PubMed, scraped on demand (no database).
- **Persona** — inferred from your GitHub languages, topics, and bio.
- **BM25 ranking** — a genuine content-based retrieval algorithm, not keyword filtering.
- **Relevance 1–10** — each paper gets a normalized relevance rating with a bar.
- **Institution tags** — which university or lab is working on it.
- **Terminal / ASCII-art UI** — monospace, block-letter logo, `$` prompts, boxed cards.

## Run

```bash
vercel dev          # full app (frontend + /api/recommend)
```

## Deploy

Deploy the repo root to Vercel. No environment variables are required.

See [`report.md`](report.md) for the full technical explanation.
