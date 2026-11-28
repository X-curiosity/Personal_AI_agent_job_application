// api/recommend.js — Vercel serverless function.
//
// The internal agent:
//   1. Fetches papers from multiple sources — arXiv, Crossref (Nature/IEEE/
//      Springer/…), and PubMed (biomedical).
//   2. Builds a "persona" from the user's GitHub profile (languages, topics,
//      bio) plus their chosen subjects, interests, and pasted bio.
//   3. Ranks every fetched paper with BM25 against that persona.

const SUBJECT_QUERIES = {
  // AI & machine learning
  "Machine Learning": "cat:cs.LG",
  "Deep Learning": "cat:cs.LG OR cat:cs.CV",
  "NLP": "cat:cs.CL",
  "Computer Vision": "cat:cs.CV",
  "Reinforcement Learning": "cat:cs.LG OR cat:cs.AI",
  "AI Agents": "cat:cs.MA OR cat:cs.AI",
  "AI in Enterprise": "cat:cs.AI OR cat:cs.SE",
  "AI in Codebase": "cat:cs.SE OR cat:cs.PL",
  // systems & computer science
  "Systems": "cat:cs.OS",
  "Distributed Systems": "cat:cs.DC",
  "Databases": "cat:cs.DB",
  "Compilers": "cat:cs.PL",
  "Networking": "cat:cs.NI",
  "Security": "cat:cs.CR",
  // robotics
  "Robotics": "cat:cs.RO",
  "Industrial Robotics": "cat:cs.RO",
  "Factory Automation": "cat:cs.RO OR cat:eess.SY",
  "Ocean Robotics": "cat:cs.RO",
  "Space Robotics": "cat:cs.RO",
  "Autonomous Vehicles": "cat:cs.RO OR cat:cs.CV",
  // biology
  "Computational Biology": "cat:q-bio.QM OR cat:q-bio.BM",
  "Bioinformatics": "cat:q-bio.QM OR cat:q-bio.GN",
  "Genomics": "cat:q-bio.GN",
  "Neuroscience": "cat:q-bio.NC",
  // chemistry
  "Computational Chemistry": "cat:physics.chem-ph OR cat:cond-mat.mtrl-sci",
  "Materials Science": "cat:cond-mat.mtrl-sci",
  "Drug Discovery": "cat:q-bio.BM OR cat:physics.chem-ph",
  // physics
  "Computational Physics": "cat:physics.comp-ph OR cat:physics.sim-ph",
  "Quantum Computing": "cat:quant-ph OR cat:cs.ET",
  "Astrophysics": "cat:astro-ph",
  // space
  "Space Systems": "cat:astro-ph.IM OR cat:physics.space-ph",
  "Satellite Engineering": "cat:eess.SP OR cat:astro-ph.IM",
  "Propulsion": "cat:physics.space-ph",
  // engineering
  "Electronics": "cat:eess.SY OR cat:eess.SP",
  "Firmware Development": "cat:cs.AR OR cat:cs.OS",
  "Mechanical Engineering": "cat:physics.app-ph",
  "Civil Engineering": "cat:physics.app-ph",
};

const UA = "Replica/1.0 (mailto:contact@replica.example)";
const TMO = (ms) => AbortSignal.timeout(ms);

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

function stripHtml(s) {
  return (s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

// Pull a short institution/lab name out of a full affiliation string.
function extractInstitution(aff) {
  const parts = (aff || "").split(/,\s*/);
  for (const p of parts) {
    if (/university|institute|lab(orator|oratoire)?|college|center|centre|school|academy|department|hospital|research/i.test(p)) {
      return p.trim().slice(0, 80);
    }
  }
  return (parts[0] || aff || "").trim().slice(0, 80);
}

// --- BM25 ranking ---------------------------------------------------------
function bm25(queryTerms, documents, k1 = 1.5, b = 0.75) {
  const N = documents.length;
  if (!N || !queryTerms.length) return documents.map((d) => ({ ...d, score: 0 }));
  const docFreq = {};
  for (const doc of documents) for (const t of new Set(doc.terms)) docFreq[t] = (docFreq[t] || 0) + 1;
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
        const idf = Math.log(1 + (N - docFreq[q] + 0.5) / (docFreq[q] + 0.5));
        score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * dl) / avgdl));
      }
      return { ...doc, score };
    })
    .sort((a, b) => b.score - a.score);
}

// --- Sources --------------------------------------------------------------
async function fetchArxiv(subjects, max = 20) {
  const queries = subjects.map((s) => SUBJECT_QUERIES[s]).filter(Boolean);
  if (!queries.length) return [];
  const search = queries.map((q) => `(${q})`).join(" OR ");
  const url =
    "https://export.arxiv.org/api/query?search_query=" + encodeURIComponent(search) +
    `&start=0&max_results=${max}&sortBy=submittedDate&sortOrder=descending`;
  const resp = await fetch(url, { headers: { "User-Agent": UA }, signal: TMO(12000) });
  if (!resp.ok) return [];
  const xml = await resp.text();
  return xml.split("<entry>").slice(1).map((e) => ({
    title: (e.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [, ""])[1].replace(/\s+/g, " ").trim(),
    summary: (e.match(/<summary[^>]*>([\s\S]*?)<\/summary>/) || [, ""])[1].replace(/\s+/g, " ").trim(),
    authors: [...e.matchAll(/<name>([\s\S]*?)<\/name>/g)].map((m) => m[1]),
    link: (e.match(/<id>([\s\S]*?)<\/id>/) || [, ""])[1].trim(),
    source: "arXiv",
  })).filter((p) => p.title && p.link);
}

async function fetchCrossref(subjects, max = 20) {
  const query = subjects.join(" OR ");
  const url = "https://api.crossref.org/works?query=" + encodeURIComponent(query) +
    `&rows=${max}&sort=relevance&select=title,abstract,author,URL,container-title,issued`;
  try {
    const resp = await fetch(url, { headers: { "User-Agent": UA }, signal: TMO(12000) });
    if (!resp.ok) return [];
    const d = await resp.json();
    return (d.message?.items || []).map((it) => {
      const insts = new Set();
      for (const a of it.author || []) for (const af of a.affiliation || []) if (af.name) insts.add(extractInstitution(af.name));
      return {
        title: (it.title || [""])[0],
        summary: stripHtml(it.abstract || ""),
        authors: (it.author || []).map((a) => [a.given, a.family].filter(Boolean).join(" ")),
        link: it.URL,
        journal: (it["container-title"] || [""])[0],
        institutions: [...insts].filter(Boolean).slice(0, 3),
        source: "Crossref",
      };
    }).filter((p) => p.title && p.link);
  } catch {
    return [];
  }
}

async function fetchPubmed(term, max = 20) {
  try {
    const s = await fetch(
      "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=" +
        encodeURIComponent(term) + `&retmax=${max}&retmode=json&sort=relevance`,
      { signal: TMO(12000) },
    );
    const sdata = await s.json();
    const ids = sdata.esearchresult?.idlist || [];
    if (!ids.length) return [];
    const e = await fetch(
      "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=" +
        ids.join(",") + "&retmode=xml",
      { signal: TMO(12000) },
    );
    const xml = await e.text();
    return xml.split(/<PubmedArticle[ >]/).slice(1).map((a) => {
      const pmid = (a.match(/<PMID[^>]*>([\s\S]*?)<\/PMID>/) || [, ""])[1].trim();
      const title = stripHtml((a.match(/<ArticleTitle>([\s\S]*?)<\/ArticleTitle>/) || [, ""])[1]);
      const abstract = stripHtml((a.match(/<AbstractText[^>]*>([\s\S]*?)<\/AbstractText>/) || [, ""])[1]);
      const authors = [...a.matchAll(/<LastName>([\s\S]*?)<\/LastName>/g)].map((m) => m[1]);
      const insts = new Set(
        [...a.matchAll(/<Affiliation>([\s\S]*?)<\/Affiliation>/g)]
          .map((m) => extractInstitution(m[1])).filter(Boolean),
      );
      return {
        title, summary: abstract,
        authors,
        link: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
        institutions: [...insts].slice(0, 3),
        source: "PubMed",
      };
    }).filter((p) => p.title);
  } catch {
    return [];
  }
}

async function fetchAllSources(subjects) {
  const results = await Promise.all([
    fetchArxiv(subjects),
    fetchCrossref(subjects),
    subjects.includes("Computational Biology") ? fetchPubmed("computational biology") : Promise.resolve([]),
  ]);
  // dedupe by title
  const seen = new Set();
  const papers = [];
  for (const list of results) for (const p of list) {
    const key = (p.title || "").toLowerCase().slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    papers.push(p);
  }
  return papers;
}

// --- GitHub persona -------------------------------------------------------
async function fetchGithubPersona(username) {
  if (!username) return [];
  try {
    const [user, repos] = await Promise.all([
      fetch(`https://api.github.com/users/${username}`, { signal: TMO(10000) }).then((r) => (r.ok ? r.json() : {})),
      fetch(`https://api.github.com/users/${username}/repos?per_page=100&sort=updated`, { signal: TMO(10000) }).then((r) => (r.ok ? r.json() : [])),
    ]);
    const kws = new Set();
    for (const w of tokenize((user.bio || ""))) kws.add(w);
    for (const repo of repos || []) {
      if (repo.language) kws.add(repo.language.toLowerCase());
      for (const t of repo.topics || []) kws.add(t.toLowerCase());
    }
    return {
      name: user.name || username,
      keywords: [...kws].slice(0, 40),
      repoCount: (repos || []).length,
    };
  } catch {
    return { name: username, keywords: [], repoCount: 0 };
  }
}

// --- handler --------------------------------------------------------------
module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const body = req.body || {};
  const subjects = Array.isArray(body.subjects) ? body.subjects : [];
  const interests = String(body.interests || "");
  const bio = String(body.bio || "");
  const github = String(body.github || "").trim();
  // Feedback signals: papers the user saved or acted on, so the recommender
  // learns what they actually care about (text of each saved/built paper).
  const saved = Array.isArray(body.saved) ? body.saved.map(String) : [];
  const acted = Array.isArray(body.acted) ? body.acted.map(String) : [];

  if (!subjects.length) return res.status(400).json({ error: "Pick at least one subject." });

  try {
    const [papers, persona] = await Promise.all([
      fetchAllSources(subjects),
      github ? fetchGithubPersona(github) : Promise.resolve(null),
    ]);

    const queryTerms = [
      ...subjects.flatMap((s) => tokenize(s)),
      ...tokenize(interests),
      ...tokenize(bio),
      ...(persona?.keywords || []),
      ...saved.flatMap((s) => tokenize(s)),      // learn from what they save
      ...acted.flatMap((a) => tokenize(a)),       // learn from what they act on
      ...acted.flatMap((a) => tokenize(a)),       // weight "acted on" higher
    ];

    const docs = papers.map((p) => ({ ...p, terms: tokenize(`${p.title} ${p.summary}`) }));
    const ranked = bm25(queryTerms, docs)
      .filter((d) => d.score > 0)
      .slice(0, 15);
    const maxScore = ranked.length ? ranked[0].score : 1;
    const final = ranked.map(({ terms, ...p }) => ({
      ...p,
      relevance: Math.min(10, Math.round((p.score / maxScore) * 1000) / 100),
    }));

    res.status(200).json({
      papers: final,
      algorithm: "bm25",
      sources: ["arXiv", "Crossref", ...(subjects.includes("Computational Biology") ? ["PubMed"] : [])],
      persona,
      count: final.length,
    });
  } catch (err) {
    res.status(502).json({ error: "Could not fetch papers: " + (err.message || "unknown") });
  }
};
