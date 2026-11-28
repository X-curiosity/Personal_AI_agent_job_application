// api/recommend.js — Vercel serverless function.
//
// The "internal agent": (1) scrapes papers from arXiv for the user's subjects,
// (2) ranks them with BM25 (a real content-based retrieval algorithm) against
// the user's interest profile, and (3) optionally enriches the top results
// with replicate / optimize / vary directions via an LLM.

const SUBJECT_QUERIES = {
  "Systems": "cat:cs.OS",
  "Distributed Systems": "cat:cs.DC",
  "Databases": "cat:cs.DB",
  "Machine Learning": "cat:cs.LG",
  "Deep Learning": "cat:cs.LG OR cat:cs.CV",
  "NLP": "cat:cs.CL",
  "Compilers": "cat:cs.PL",
  "Networking": "cat:cs.NI",
  "Security": "cat:cs.CR",
  "Computational Biology": "cat:q-bio.QM OR cat:q-bio.BM",
  "Computational Chemistry": "cat:physics.chem-ph OR cat:cond-mat.mtrl-sci",
  "Computational Physics": "cat:physics.comp-ph OR cat:physics.sim-ph",
  "Electronics": "cat:eess.SY OR cat:eess.SP",
  "Firmware Development": "cat:cs.AR OR cat:cs.OS",
};

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "in", "for", "on", "with", "is", "are",
  "as", "by", "this", "that", "we", "our", "using", "based", "via", "from", "into",
  "at", "it", "its", "be", "been", "has", "have", "can", "will", "also", "new", "which",
]);

function tokenize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

// --- BM25 ranking ---------------------------------------------------------
// Scores documents against a query; returns documents with a `score`, sorted
// descending. k1 and b are the standard BM25 free parameters.
function bm25(queryTerms, documents, k1 = 1.5, b = 0.75) {
  const N = documents.length;
  if (!N || !queryTerms.length) return documents.map((d) => ({ ...d, score: 0 }));
  const docFreq = {};
  for (const doc of documents) {
    for (const t of new Set(doc.terms)) docFreq[t] = (docFreq[t] || 0) + 1;
  }
  const avgdl = documents.reduce((s, d) => s + d.terms.length, 0) / N;
  return documents
    .map((doc) => {
      const tf = {};
      for (const t of doc.terms) tf[t] = (tf[t] || 0) + 1;
      const dl = doc.terms.length;
      let score = 0;
      for (const q of queryTerms) {
        const f = tf[q] || 0;
        if (!f) continue;
        const df = docFreq[q] || 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * dl) / avgdl));
      }
      return { ...doc, score };
    })
    .sort((a, b) => b.score - a.score);
}

// --- arXiv scraping -------------------------------------------------------
async function fetchArxiv(subjects, max = 30) {
  const queries = subjects.map((s) => SUBJECT_QUERIES[s]).filter(Boolean);
  if (!queries.length) return [];
  const search = queries.map((q) => `(${q})`).join(" OR ");
  const url =
    "https://export.arxiv.org/api/query?search_query=" +
    encodeURIComponent(search) +
    `&start=0&max_results=${max}&sortBy=submittedDate&sortOrder=descending`;
  const resp = await fetch(url, { headers: { "User-Agent": "Replica/1.0" }, signal: AbortSignal.timeout(12000) });
  if (!resp.ok) throw new Error("arXiv request failed");
  const xml = await resp.text();
  return xml
    .split("<entry>")
    .slice(1)
    .map((e) => {
      const title = (e.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [, ""])[1]
        .replace(/\s+/g, " ")
        .trim();
      const summary = (e.match(/<summary[^>]*>([\s\S]*?)<\/summary>/) || [, ""])[1]
        .replace(/\s+/g, " ")
        .trim();
      const id = (e.match(/<id>([\s\S]*?)<\/id>/) || [, ""])[1].trim();
      const published = (e.match(/<published>([\s\S]*?)<\/published>/) || [, ""])[1];
      const authors = [...e.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => m[1]);
      return { title, summary, authors, link: id, published };
    })
    .filter((p) => p.title && p.link);
}

// --- optional LLM enrichment ---------------------------------------------
async function addDirections(papers) {
  const key = process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY || "";
  if (!key) return papers; // no key -> return papers without the 3 directions
  const provider = process.env.OPENAI_API_KEY ? "openai" : "anthropic";
  const enriched = [];
  for (const p of papers.slice(0, 8)) {
    try {
      const prompt =
        `You are helping a full-stack engineer build on a research paper.\n\n` +
        `Title: ${p.title}\nAbstract: ${p.summary}\n\n` +
        `Give three concise directions (1-2 sentences each):\n` +
        `1. Replicate — how to reproduce the result.\n` +
        `2. Optimize — how to match the performance with fewer resources.\n` +
        `3. Vary — how to rebuild the same thing and observe different behaviors.\n\n` +
        `Return JSON only: {"replicate": "...", "optimize": "...", "vary": "..."}`;
      let text = "";
      if (provider === "openai") {
        const r = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
          body: JSON.stringify({ model: "gpt-4o-mini", messages: [{ role: "user", content: prompt }], temperature: 0.4 }),
        });
        const d = await r.json();
        text = d.choices?.[0]?.message?.content || "";
      } else {
        const r = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: "claude-3-5-haiku-latest", max_tokens: 400, messages: [{ role: "user", content: prompt }] }),
        });
        const d = await r.json();
        text = d.content?.[0]?.text || "";
      }
      const m = text.match(/\{[\s\S]*\}/);
      const dirs = m ? JSON.parse(m[0]) : {};
      enriched.push({ ...p, directions: dirs });
    } catch {
      enriched.push(p);
    }
  }
  return enriched.concat(papers.slice(8));
}

// --- handler --------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  const body = req.body || {};
  const subjects = Array.isArray(body.subjects) ? body.subjects : [];
  const interests = String(body.interests || "");

  if (!subjects.length) {
    res.status(400).json({ error: "Pick at least one subject." });
    return;
  }

  try {
    const papers = await fetchArxiv(subjects);
    const queryTerms = [
      ...subjects.flatMap((s) => tokenize(s)),
      ...tokenize(interests),
    ];
    const docs = papers.map((p) => ({ ...p, terms: tokenize(`${p.title} ${p.summary}`) }));
    const ranked = bm25(queryTerms, docs)
      .filter((d) => d.score > 0)
      .slice(0, 12)
      .map(({ terms, ...p }) => ({ ...p, score: Math.round(p.score * 100) / 100 }));

    let result = ranked;
    if (process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY) {
      result = await addDirections(ranked);
    }

    res.status(200).json({ papers: result, algorithm: "bm25", count: result.length });
  } catch (err) {
    res.status(502).json({ error: "Could not fetch papers: " + (err.message || "unknown") });
  }
};
