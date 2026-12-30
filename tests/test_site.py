"""Smoke tests: serve site/ over HTTP and check it is complete and secret-free.
Run: python3 -m pytest tests/ -q   (no network to GitHub required)"""
import re, subprocess, sys, time, urllib.request, urllib.error
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "site"
PORT = 8799

@pytest.fixture(scope="module", autouse=True)
def server():
    proc = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=SITE,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(30):
            try:
                urllib.request.urlopen(f"http://localhost:{PORT}/", timeout=1); break
            except Exception: time.sleep(0.2)
        yield
    finally: proc.terminate()

def get(path):
    with urllib.request.urlopen(f"http://localhost:{PORT}{path}", timeout=5) as r:
        return r.status, r.read()

def test_all_pages_and_assets_serve():
    for p in ["/", "/styles.css", "/app.js", "/data.js", "/favicon.png", "/og.png",
              "/robots.txt", "/sitemap.xml", "/_headers", "/_redirects"]:
        status, _ = get(p); assert status == 200, p

def test_every_local_asset_in_html_exists():
    _, html = get("/")
    for ref in re.findall(r'(?:href|src)="(/[^"]+)"', html.decode()):
        assert (SITE / ref.lstrip("/")).exists(), ref

def test_data_js_projects_and_images():
    data = (SITE / "data.js").read_text()
    assert data.count('repo:') == 10 and data.count('title:') == 11
    assert "plain-sailing" not in data and "personal-website" not in data
    assert "code-intelligence-mcp" in data and "advent-of-code" in data
    assert "https://aweigh.co.uk/" in data
    for img in re.findall(r'image:"(/[^"]+)"', data):
        assert (SITE / img.lstrip("/")).exists(), img
    assert "Tim-Snow" in data and "timsnow.dev" in (SITE / "index.html").read_text()

def test_no_secrets_or_token_usage():
    # Client-side code only: the server-side proxy in functions/ may use
    # Authorization, but only with a secret that never reaches the browser.
    blob = "\n".join(p.read_text(errors="ignore") for p in SITE.rglob("*") if p.is_file() and "functions" not in p.parts and p.suffix in {".js", ".html", ".css", ".txt"})
    assert "ghp_" not in blob and "github_pat_" not in blob
    assert "Authorization" not in blob and "REACT_APP_API_KEY" not in blob

def test_no_past_employer_history_or_activity_feed():
    blob = "\n".join(p.read_text(errors="ignore") for p in SITE.rglob("*")
                     if p.is_file() and p.suffix in {".js", ".html"})
    for banned in ["Santander", "SimplyWrapped", "short version",
                   "Recent activity", 'id="activity"', 'id="feed"', "loadFeed",
                   "events/public", "stat-repos", "stat-followers"]:
        assert banned not in blob, banned

def test_no_blurb_copy_only_name_profession_portfolio_contact():
    html = (SITE / "index.html").read_text()
    data = (SITE / "data.js").read_text()
    blob = html + "\n" + data + "\n" + (SITE / "app.js").read_text()
    for banned in ['id="about"', 'id="work"', 'id="detail"', 'id="contact"',
                   "contact-form", "contact-actions",
                   "blurb:", "about:", 'class="lede"', "about-text", "openDetail",
                   "detail-body", "Get in", "Selected work"]:
        assert banned not in blob, banned
    assert "Software Engineer" in html
    assert 'href="#portfolio"' in html and 'href="#contact"' not in html
    assert "<nav" not in html and "<h2>Portfolio" not in html
    assert data.count('repo:') == 10 and data.count('title:') == 11 and "blurb" not in data and "about" not in data

def test_header_and_hero_layout():
    html = (SITE / "index.html").read_text()
    header = html[html.index("<header"):html.index("</header>")]
    hero = html[html.index('<section class="hero">'):html.index("</section>")]
    # No avatar in the header/nav: text buttons only.
    assert "avatar" not in header and "<img" not in header
    assert "https://github.com/Tim-Snow" in header and "GitHub" in header
    assert 'href="mailto:me@timsnow.dev"' in header and ">Contact<" in header
    # Big profile picture to the right of the hero text, vertically centered.
    assert '<div class="hero-text">' in hero
    assert hero.index('<div class="hero-text">') < hero.index('<img class="avatar"')
    assert 'src="https://avatars.githubusercontent.com/u/4265090?v=4"' in hero
    assert 'width="320" height="320"' in hero
    css = (SITE / "styles.css").read_text()
    assert ".hero{display:flex;align-items:center" in css
    assert ".hero-text{flex:1 1 auto;min-width:0}" in css
    avatar_rule = css[css.index(".avatar"):css.index(".hero{")]
    assert "position:absolute" not in avatar_rule and "margin" not in avatar_rule
    assert "flex:0 0 auto" in avatar_rule
    assert "@media(max-width:900px){.hero{flex-direction:column" in css
    assert ".hero-text{text-align:center}" in css
    assert ".avatar{align-self:center" in css
    assert "Senior Mobile Developer at Simply Cook" in hero
    assert "BSc (Hons) Computer Science (Games)" in hero

def test_csp_allows_hero_image_and_inline_json_ld():
    import base64, hashlib
    headers = (SITE / "_headers").read_text()
    csp = next(line.strip() for line in headers.splitlines() if line.strip().startswith("Content-Security-Policy:"))
    # Hero image must come from a host allowed by img-src (github.com/Tim-Snow.png
    # is a 302 to avatars.githubusercontent.com, but CSP checks the initial URL).
    html = (SITE / "index.html").read_text()
    hero_src = re.search(r'<img class="avatar" src="([^"]+)"', html).group(1)
    assert "https://" + hero_src.split("://", 1)[1].split("/", 1)[0] in csp.split("img-src", 1)[1].split(";", 1)[0]
    # Inline JSON-LD must be covered by a script-src hash of its exact content.
    script = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S).group(1)
    digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    assert f"'sha256-{digest}'" in csp.split("script-src", 1)[1].split(";", 1)[0]

def test_deploy_config_points_at_timsnow():
    assert "timsnow" in (ROOT / "wrangler.toml").read_text()
    assert "www.timsnow.dev" in (SITE / "_redirects").read_text()
    assert "api.github.com" not in (SITE / "_headers").read_text()  # browser only talks to /api/github
    fn = ROOT / "functions" / "api" / "_middleware.js"
    assert fn.exists() and "caches.default" in fn.read_text()
