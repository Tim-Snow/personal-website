/* Renders the portfolio from local data, enriching card meta with
   live GitHub data. Degrades gracefully if the API fails. */
(function () {
  const { githubUser, projects } = window.SITE;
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

  let reposByName = {};
  function renderGrid() {
    $("#grid").innerHTML = projects.map((p) => {
      const r = p.repo ? reposByName[p.repo] : null;
      const meta = [p.tag, r?.language, r && r.stargazers_count ? "★ " + r.stargazers_count : ""].filter(Boolean).join(" · ");
      const href = p.url || `https://github.com/${githubUser}/${p.repo}`;
      return `<a class="card" href="${href}" target="_blank" rel="noopener">
        ${p.image ? `<img src="${p.image}" alt="" loading="lazy">` : `<div style="aspect-ratio:16/9;display:grid;place-items:center;background:#1c1c20;font-size:3rem">⌨</div>`}
        <span class="card-body"><h3>${esc(p.title)}</h3><span class="card-meta">${esc(meta)}</span></span>
      </a>`;
    }).join("");
  }

  $("#year").textContent = new Date().getFullYear();
  renderGrid();
  (async () => {
    try {
      const repos = await getJSON(`/api/github/users/${githubUser}/repos?per_page=100`);
      reposByName = Object.fromEntries(repos.map((r) => [r.name, r]));
      renderGrid();
    } catch { /* local fallback already rendered, that is the point */ }
  })();
})();
