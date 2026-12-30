// Server-side proxy for the GitHub public API.
// The browser only ever calls /api/github/*, so visitors never hit the
// unauthenticated 60/hr per-IP limit: responses are cached at the edge
// for 10 minutes, meaning one upstream fetch per POP, not per visitor.
// If a GITHUB_TOKEN secret is set on the Pages project it is used here
// (server-side only, never shipped to the client) for a higher limit.
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const upstream = "https://api.github.com" + url.pathname.replace(/^\/api\/github/, "") + url.search;
  const cache = caches.default;
  const cached = await cache.match(context.request);
  if (cached) return cached;
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "timsnow.dev" };
  if (context.env?.GITHUB_TOKEN) headers.Authorization = "Bearer " + context.env.GITHUB_TOKEN;
  const res = await fetch(upstream, { headers });
  const body = await res.text();
  const response = new Response(body, {
    status: res.status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=600, s-maxage=600",
      "Access-Control-Allow-Origin": "https://timsnow.dev",
    },
  });
  if (res.ok) context.waitUntil(cache.put(context.request, response.clone()));
  return response;
}
