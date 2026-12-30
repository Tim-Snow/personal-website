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
    assert data.count('repo:') == 10
    for img in re.findall(r'image:"(/[^"]+)"', data):
        assert (SITE / img.lstrip("/")).exists(), img
    assert "Tim-Snow" in data and "timsnow.dev" in (SITE / "index.html").read_text()

def test_no_secrets_or_token_usage():
    # Client-side code only: the server-side proxy in functions/ may use
    # Authorization, but only with a secret that never reaches the browser.
    blob = "\n".join(p.read_text(errors="ignore") for p in SITE.rglob("*") if p.is_file() and "functions" not in p.parts and p.suffix in {".js", ".html", ".css", ".txt"})
    assert "ghp_" not in blob and "github_pat_" not in blob
    assert "Authorization" not in blob and "REACT_APP_API_KEY" not in blob

def test_deploy_config_points_at_timsnow():
    assert "timsnow" in (ROOT / "wrangler.toml").read_text()
    assert "www.timsnow.dev" in (SITE / "_redirects").read_text()
    assert "api.github.com" not in (SITE / "_headers").read_text()  # browser only talks to /api/github
    fn = ROOT / "functions" / "api" / "_middleware.js"
    assert fn.exists() and "caches.default" in fn.read_text()
