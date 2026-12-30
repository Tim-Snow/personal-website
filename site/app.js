/* GitHub's public API allows unauthenticated reads (60 req/hour per IP).
   Everything degrades gracefully if it fails. */
(function () {
  const { githubUser, email, projects } = window.SITE;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function getJSON(url, timeout = 8000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctrl.signal, headers: { Accept: "application/vnd.github+json" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  /* ---- Portfolio: render from local data first, enrich with live GitHub stats ---- */
  let reposByName = {};
  function renderGrid() {
    const grid = $("#grid");
    grid.innerHTML = projects.map((p, i) => {
      const r = reposByName[p.repo];
      const meta = [p.tag, r?.language, r && r.stargazers_count ? "★ " + r.stargazers_count : ""].filter(Boolean).join(" · ");
      return `<button class="card" data-index="${i}" aria-label="${esc(p.title)}, open details">
        ${p.image ? `<img src="${p.image}" alt="" loading="lazy">` : `<div style="aspect-ratio:16/9;display:grid;place-items:center;background:#1c1c20;font-size:3rem">⌨</div>`}
        <span class="card-body"><h3>${esc(p.title)}</h3><p>${esc(p.blurb)}</p><span class="card-meta">${esc(meta)}</span></span>
      </button>`;
    }).join("");
    grid.querySelectorAll(".card").forEach((el) => el.addEventListener("click", () => openDetail(+el.dataset.index)));
  }

  /* ---- Detail dialog ---- */
  const dlg = $("#detail"); let current = 0;
  function openDetail(i) {
    current = (i + projects.length) % projects.length;
    const p = projects[current], r = reposByName[p.repo];
    $("#detail-kicker").textContent = `${current + 1} / ${projects.length} · ${p.tag}`;
    $("#detail-title").textContent = p.title;
    $("#detail-meta").textContent = r ? `${r.language || ""} ${r.stargazers_count ? "· ★ " + r.stargazers_count : ""} · Updated ${fmtDate(r.updated_at)}` : "";
    $("#detail-body").innerHTML = p.about.map((x) => `<p>${esc(x)}</p>`).join("");
    const img = $("#detail-img"); if (p.image) { img.src = p.image; img.hidden = false; } else img.hidden = true;
    $("#detail-link").href = `https://github.com/${githubUser}/${p.repo}`;
    dlg.showModal();
  }
  $("#detail-close").addEventListener("click", () => dlg.close());
  $("#detail-prev").addEventListener("click", () => openDetail(current - 1));
  $("#detail-next").addEventListener("click", () => openDetail(current + 1));
  dlg.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") openDetail(current - 1); if (e.key === "ArrowRight") openDetail(current + 1); });

  /* ---- Activity feed ---- */
  const VERBS = { PushEvent: "pushed to", CreateEvent: "created", ForkEvent: "forked", WatchEvent: "starred", IssueCommentEvent: "commented on", DeleteEvent: "deleted in", PullRequestEvent: "opened a PR in", ReleaseEvent: "released in" };
  async function loadFeed() {
    // Cache the rendered feed: the unauthenticated API only allows 60 req/hr
    // per IP, and each push needs an extra request to resolve its message.
    const CACHE_KEY = "timsnow-feed-v1", TTL = 10 * 60 * 1000;
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch { /* ignore */ }
    if (cached?.html && Date.now() - cached.ts < TTL) { $("#feed").innerHTML = cached.html; return; }
    try {
      const events = await getJSON(`/api/github/users/${githubUser}/events/public?per_page=30`);
      const seen = new Set();
      const items = [];
      for (const e of events) {
        if (!VERBS[e.type]) continue;
        const key = e.type === "PushEvent" ? `${e.repo.name}@${e.payload?.head || e.id}` : e.id;
        if (seen.has(key)) continue; seen.add(key);
        items.push(e);
        if (items.length === 6) break;
      }
      // Events only carry a head SHA for pushes; resolve it to a commit message.
      const messages = await Promise.all(items.map(async (e) => {
        if (e.type !== "PushEvent" || !e.payload?.head) return null;
        try {
          const c = await getJSON(`/api/github/repos/${e.repo.name}/commits/${e.payload.head}`);
          return c?.commit?.message?.split("\n")[0] || null;
        } catch { return null; }
      }));
      const html = items.length ? items.map((e, i) => {
        const repo = `<a href="https://github.com/${esc(e.repo.name)}" target="_blank" rel="noopener">${esc(e.repo.name)}</a>`;
        const body = messages[i]
          ? `<strong>${esc(messages[i])}</strong> <span class="muted">in</span> ${repo}`
          : `${esc(VERBS[e.type])} ${repo}`;
        return `<li><time datetime="${esc(e.created_at)}">${fmtDate(e.created_at)}</time><span>${body}</span></li>`;
      }).join("") : `<li class="muted">No public activity to show right now.</li>`;
      $("#feed").innerHTML = html;
      if (items.every((e, i) => e.type !== "PushEvent" || messages[i])) {
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), html })); } catch { /* ignore */ }
      }
    } catch {
      if (cached?.html) { $("#feed").innerHTML = cached.html; return; }
      $("#feed").innerHTML = `<li class="muted">Live feed unavailable (GitHub rate limit or offline). See the full history on <a href="https://github.com/${githubUser}" target="_blank" rel="noopener">GitHub ↗</a>.</li>`;
    }
  }

  /* ---- Contact: build a real mailto, no fake backend ---- */
  $("#contact-form").addEventListener("submit", (e) => {
    e.preventDefault(); const f = new FormData(e.target);
    const subject = encodeURIComponent(`[${f.get("subject")}] from ${f.get("name")} <${f.get("email")}>`);
    location.href = `mailto:${email}?subject=${subject}&body=${encodeURIComponent(f.get("message"))}`;
  });

  /* ---- Boot ---- */
  $("#year").textContent = new Date().getFullYear();
  renderGrid(); loadFeed();
  (async () => {
    try {
      const [profile, repos] = await Promise.all([
        getJSON(`/api/github/users/${githubUser}`),
        getJSON(`/api/github/users/${githubUser}/repos?per_page=100`),
      ]);
      $("#stat-repos").textContent = profile.public_repos;
      $("#stat-followers").textContent = profile.followers;
      if (profile.avatar_url) { const a = $("#avatar"); a.src = profile.avatar_url; a.alt = "Tim Snow"; a.hidden = false; }
      reposByName = Object.fromEntries(repos.map((r) => [r.name, r]));
      renderGrid();
    } catch { /* local fallback already rendered, that is the point */ }
  })();
})();
