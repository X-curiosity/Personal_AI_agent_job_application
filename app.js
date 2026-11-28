// Replica — paper recommendations for full-stack engineering & science.

const $ = (id) => document.getElementById(id);

const SUBJECTS = [
  "Systems", "Distributed Systems", "Databases", "Machine Learning",
  "Deep Learning", "NLP", "Compilers", "Networking", "Security",
  "Computational Biology", "Computational Chemistry", "Computational Physics",
  "Electronics", "Firmware Development",
];

const PREFS_KEY = "replica-prefs";
let selected = new Set();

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
  for (const s of SUBJECTS) {
    const c = document.createElement("button");
    c.type = "button";
    c.className = "chip" + (selected.has(s) ? " active" : "");
    c.textContent = s;
    c.addEventListener("click", () => {
      selected.has(s) ? selected.delete(s) : selected.add(s);
      c.classList.toggle("active");
      $("go").disabled = !selected.size;
    });
    box.append(c);
  }
}

function show(view) {
  $("view-onboard").hidden = view !== "onboard";
  $("view-results").hidden = view !== "results";
  $("view-loading").hidden = view !== "loading";
}

function showOnboarding() {
  show("onboard");
  $("go").disabled = !selected.size;
}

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
        <a class="card-link" href="${esc(p.link)}" target="_blank" rel="noopener">read the paper ↗</a>
      </div>
      <div class="relevance">
        <div class="num">${relText}<span class="out">/10</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="pct">${pct}% match</div>
      </div>
    </div>`;
  return el;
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
      body: JSON.stringify({ subjects: [...selected], interests, github, bio }),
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
    } else {
      pl.hidden = true;
    }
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
