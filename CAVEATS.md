# Caveats & remediation options

Generated 2026-11-28 · scope: build · skill: build-review-verify

| # | Severity | Location | Caveat | Simplest fix | Docs | Status |
|---|---|---|---|---|---|---|
| 1 | P1 | `api/recommend.js` | replicate/optimize/vary directions only appear when an LLM key is set; otherwise papers show abstract + score only | set `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` in the Vercel project env | https://platform.openai.com/docs | defer (needs key) |
| 2 | P2 | `api/recommend.js` | arXiv scrape + BM25 run synchronously per request; no caching, so repeat requests re-fetch | add a short in-memory/TTL cache keyed on `subjects+interests` | https://vercel.com/docs | defer |
| 3 | P2 | `app.js` | results capped at 12 with no pagination | add a "load more" / offset parameter to `/api/recommend` | — | defer |

## Notes

- The recommendation is **content-based (BM25)** — there is no collaborative signal because there is no user base yet. This is a design choice, not a gap.
- No secrets are present; the only optional credential is the LLM key, read from the environment.
- arXiv is scraped over HTTPS with a 12s timeout and a fallback error message in the UI.
