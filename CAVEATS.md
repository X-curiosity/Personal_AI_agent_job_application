# Caveats & remediation options

Generated 2026-11-28 · scope: build (multi-source recommender + UI) · skill: build-review-verify

| # | Severity | Location | Caveat | Simplest fix | Docs | Status |
|---|---|---|---|---|---|---|
| 1 | P2 | `api/recommend.js` | arXiv API exposes no author affiliations, so arXiv-only papers show no institution tag (Crossref + PubMed do) | add an affiliation lookup (e.g. Semantic Scholar API, which returns author affiliations) | https://api.semanticscholar.org | defer |
| 2 | P2 | `api/recommend.js` | Papers are re-fetched on every request (no cache); slow / rate-limit-prone at scale | add a short TTL cache keyed on subjects+interests | https://vercel.com/docs | defer |
| 3 | P2 | `app.js` | Relevance is **relative** (top match = 10.00), not an absolute quality score | switch to a calibrated absolute score (sigmoid over raw BM25) | — | defer |
| 4 | P2 | `api/recommend.js` | GitHub API unauthenticated rate limit is 60 req/hr; heavy use of the persona fetch can 429 | add a `GITHUB_TOKEN` env var (raises limit to 5000/hr) | https://docs.github.com/en/rest | defer |

## Notes

- Google Scholar and LinkedIn are intentionally **not** scraped (ToS + bot-blocking); Crossref + PubMed + arXiv cover the sources, and LinkedIn is replaced by a pasted-bio field.
- Fixed during this pass: `app.js` referenced `#results-title`, which was missing in `index.html` — added the id (caused a "Cannot set properties of null" error that blocked results from rendering).
