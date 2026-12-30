# timsnow.dev

Tim Snow's personal site, rebuilt from scratch as a **dependency-free static site**
(`site/`), replacing the 2019 React 16 / create-react-app / Material-UI app.

## Why the rewrite

- The old site was a 2019 React 16 / create-react-app app on Firebase. The
  replacement is a dependency-free static site.
- It reads GitHub's public API unauthenticated (60 req/hr/IP) and renders
  local fallback content if the API is down.
- No build step, no `node_modules`, no Firebase. Just HTML/CSS/JS.

## Local preview

```sh
cd site && python3 -m http.server 8000   # http://localhost:8000
```

## Deploy (Cloudflare Pages)

One-time: in the Cloudflare dashboard create a Pages project named `timsnow`,
then add the custom domain `timsnow.dev`. Cloudflare creates the DNS records
and the free TLS certificate; `www.timsnow.dev` is handled by `site/_redirects`
(301 → apex) plus a `www` CNAME in the Pages custom-domains list.

Then either:

```sh
npx wrangler pages deploy site --project-name timsnow
```

or push to GitHub, and `.github/workflows/deploy.yml` deploys automatically.
Required repo secrets: `CLOUDFLARE_API_TOKEN` (scoped to Pages edit only) and
`CLOUDFLARE_ACCOUNT_ID`. No GitHub token is used anywhere.

## Editing

Portfolio copy lives in `site/data.js`; layout in `site/index.html`;
styles in `site/styles.css`; live GitHub fetching in `site/app.js`.
