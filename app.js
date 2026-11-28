// Replica — paper recommendations for full-stack engineering.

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
    }
  } catch {}
}

function savePrefs() {
  localStorage.setItem(PREFS_KEY, JSON.stringify({ subjects: [...selected], interests: $("interests").value }));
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
      if (selected.has(s)) selected.delete(s);
      else selected.add(s);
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
  setTimeout(() => (e.hidden = true), 5000);
}

function paperCard(p) {
  const el = document.createElement("div");
  el.className = "card";
  const dirs = p.directions;
  const dirHtml = dirs
    ? `<div class="dir">
        ${dirs.replicate ? `<div class="dir-row"><b>Replicate</b> — ${esc(dirs.replicate)}</div>` : ""}
        ${dirs.optimize ? `<div class="dir-row"><b>Optimize</b> — ${esc(dirs.optimize)}</div>` : ""}
        ${dirs.vary ? `<div class="dir-row"><b>Vary</b> — ${esc(dirs.vary)}</div>` : ""}
       </div>`
    : "";
  el.innerHTML = `
    <div class="card-top">
      <div class="card-title">${esc(p.title)}</div>
      <span class="score">relevance ${p.score}</span>
    </div>
    <div class="card-meta">${esc((p.authors || []).slice(0, 4).join(", "))}${p.published ? " · " + esc(p.published.slice(0, 10)) : ""}</div>
    <div class="card-abstract">${esc(p.summary)}</div>
    ${dirHtml}
    <a class="card-link" href="${esc(p.link)}" target="_blank" rel="noopener">Read the paper ↗</a>`;
  return el;
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

async function recommend() {
  const interests = $("interests").value;
  if (!selected.size) return;
  savePrefs();
  show("loading");
  $("error").hidden = true;
  try {
    const r = await fetch("/api/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subjects: [...selected], interests }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "Something went wrong");
    $("results-title").textContent = "Recommendations";
    $("results-sub").textContent = `${data.count} papers, ranked by BM25 against your interests.`;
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
$("prefs").addEventListener("click", showOnboarding);

loadPrefs();
renderChips();
if (selected.size) recommend();
else showOnboarding();
