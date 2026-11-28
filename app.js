// Replica — paper recommendations for full-stack engineering & science.

const $ = (id) => document.getElementById(id);

// Main fields -> subfields (each subfield maps to arXiv categories in the API).
const FIELD_GROUPS = [
  ["AI & Machine Learning", ["Machine Learning", "Deep Learning", "NLP", "Computer Vision", "Reinforcement Learning", "AI Agents", "AI in Enterprise", "AI in Codebase"]],
  ["Systems & CS", ["Systems", "Distributed Systems", "Databases", "Compilers", "Networking", "Security"]],
  ["Robotics", ["Robotics", "Industrial Robotics", "Factory Automation", "Ocean Robotics", "Space Robotics", "Autonomous Vehicles"]],
  ["Biology", ["Computational Biology", "Bioinformatics", "Genomics", "Neuroscience"]],
  ["Chemistry", ["Computational Chemistry", "Materials Science", "Drug Discovery"]],
  ["Physics", ["Computational Physics", "Quantum Computing", "Astrophysics"]],
  ["Space", ["Space Systems", "Satellite Engineering", "Propulsion"]],
  ["Engineering", ["Electronics", "Firmware Development", "Mechanical Engineering", "Civil Engineering"]],
];

const PREFS_KEY = "replica-prefs";
const SAVED_KEY = "replica-saved";
const ACTED_KEY = "replica-acted";

let selected = new Set();
let savedPapers = [];
let actedPapers = [];

function loadJSON(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } }

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY));
    if (p && Array.isArray(p.subjects)) {
      selected = new Set(p.subjects);
      $("interests").value = p.interests || "";
      $("github").value = p.github || "";
      $("bio").value = p.bio || "";
    }
  } catch {}
  savedPapers = loadJSON(SAVED_KEY);
  actedPapers = loadJSON(ACTED_KEY);
}

function savePrefs() {
  localStorage.setItem(PREFS_KEY, JSON.stringify({
    subjects: [...selected],
    interests: $("interests").value,
    github: $("github").value,
    bio: $("bio").value,
  }));
}

function renderChips() {
  const box = $("chips");
  box.textContent = "";
  for (const [group, subjects] of FIELD_GROUPS) {
    const g = document.createElement("div");
    g.className = "chip-group";
    const label = document.createElement("div");
    label.className = "chip-group-label";
    label.textContent = group;
    g.append(label);
    for (const s of subjects) {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "chip" + (selected.has(s) ? " active" : "");
      c.textContent = s;
      c.addEventListener("click", () => {
        selected.has(s) ? selected.delete(s) : selected.add(s);
        c.classList.toggle("active");
        $("go").disabled = !selected.size;
      });
      g.append(c);
    }
    box.append(g);
  }
}

function show(view) {
  $("view-onboard").hidden = view !== "onboard";
  $("view-results").hidden = view !== "results";
  $("view-loading").hidden = view !== "loading";
}
function showOnboarding() { show("onboard"); $("go").disabled = !selected.size; }
function showError(msg) {
  const e = $("error");
  e.textContent = msg;
  e.hidden = false;
  setTimeout(() => (e.hidden = true), 6000);
}
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function paperCard(p) {
  const el = document.createElement("div");
  el.className = "card";
  const rel = p.relevance ?? 0;
  const relText = rel.toFixed(2);
  const pct = Math.round(rel * 10);
  const authors = (p.authors || []).slice(0, 3).join(", ");
  const isSaved = savedPapers.some((x) => x.title === p.title);
  const isActed = actedPapers.some((x) => x.title === p.title);
  const tags = [
    `<span class="tag src">${esc(p.source)}</span>`,
    ...(p.institutions || []).map((i) => `<span class="tag inst">${esc(i)}</span>`),
  ].join("");
  el.innerHTML = `
    <div class="card-head">
      <div class="card-body">
        <div class="card-title">${esc(p.title)}</div>
        <div class="card-meta">${esc(authors)}${p.journal ? ` · ${esc(p.journal)}` : ""}</div>
        <div class="card-abstract">${esc(p.summary)}</div>
        <div class="tags">${tags}</div>
        <div class="card-actions">
          <a class="card-link" href="${esc(p.link)}" target="_blank" rel="noopener">read ↗</a>
          <button class="act-btn${isSaved ? " on" : ""}" data-act="save">${isSaved ? "[saved ✓]" : "[save]"}</button>
          <button class="act-btn${isActed ? " on" : ""}" data-act="built">${isActed ? "[built ✓]" : "[built it]"}</button>
        </div>
      </div>
      <div class="relevance">
        <div class="num">${relText}<span class="out">/10</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="pct">${pct}% match</div>
      </div>
    </div>`;
  el.querySelector('[data-act="save"]').addEventListener("click", () => toggleSave(p, el));
  el.querySelector('[data-act="built"]').addEventListener("click", () => toggleActed(p, el));
  return el;
}

function toggleSave(p, el) {
  const i = savedPapers.findIndex((x) => x.title === p.title);
  if (i >= 0) savedPapers.splice(i, 1);
  else savedPapers.push({ title: p.title, summary: p.summary });
  localStorage.setItem(SAVED_KEY, JSON.stringify(savedPapers));
  refreshActionButtons(el, p);
}
function toggleActed(p, el) {
  const i = actedPapers.findIndex((x) => x.title === p.title);
  if (i >= 0) actedPapers.splice(i, 1);
  else actedPapers.push({ title: p.title, summary: p.summary });
  localStorage.setItem(ACTED_KEY, JSON.stringify(actedPapers));
  refreshActionButtons(el, p);
}
function refreshActionButtons(el, p) {
  const saved = savedPapers.some((x) => x.title === p.title);
  const acted = actedPapers.some((x) => x.title === p.title);
  const s = el.querySelector('[data-act="save"]');
  const a = el.querySelector('[data-act="built"]');
  s.textContent = saved ? "[saved ✓]" : "[save]";
  s.classList.toggle("on", saved);
  a.textContent = acted ? "[built ✓]" : "[built it]";
  a.classList.toggle("on", acted);
}

async function recommend() {
  const interests = $("interests").value;
  const github = $("github").value.trim();
  const bio = $("bio").value;
  if (!selected.size) return;
  savePrefs();
  show("loading");
  $("error").hidden = true;
  try {
    const r = await fetch("/api/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subjects: [...selected],
        interests,
        github,
        bio,
        saved: savedPapers.map((x) => `${x.title} ${x.summary}`),
        acted: actedPapers.map((x) => `${x.title} ${x.summary}`),
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Something went wrong");

    $("results-title").textContent = "recommendations";
    $("results-sub").textContent =
      `${data.count} papers · ${(data.sources || []).join(" + ")} · ranked by BM25`;
    const pl = $("persona-line");
    if (data.persona && data.persona.keywords?.length) {
      pl.hidden = false;
      pl.textContent = `persona (${data.persona.name}): ${data.persona.keywords.slice(0, 12).join(" · ")}`;
    } else pl.hidden = true;
    const list = $("list");
    list.textContent = "";
    for (const p of data.papers || []) list.append(paperCard(p));
    $("empty").hidden = (data.papers || []).length > 0;
    show("results");
  } catch (err) {
    show("onboard");
    showError(err.message || "Could not fetch papers");
  }
}

$("go").addEventListener("click", recommend);
$("interests").addEventListener("keydown", (e) => { if (e.key === "Enter") recommend(); });
$("github").addEventListener("keydown", (e) => { if (e.key === "Enter") recommend(); });
$("prefs").addEventListener("click", showOnboarding);

loadPrefs();
renderChips();
if (selected.size) recommend();
else showOnboarding();
