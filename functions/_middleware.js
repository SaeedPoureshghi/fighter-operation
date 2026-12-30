// Cloudflare Pages Function: turns the relative social preview links in
// index.html into absolute URLs on whatever domain served the page.
const SELECTORS = [
  ['link[rel="canonical"]', "href"],
  ['meta[property="og:url"]', "content"],
  ['meta[property="og:image"]', "content"],
  ['meta[property="og:image:secure_url"]', "content"],
  ['meta[name="twitter:image"]', "content"],
];

export async function onRequest({ request, next }) {
  const response = await next();
  if (!(response.headers.get("content-type") || "").includes("text/html")) return response;

  const { origin } = new URL(request.url);
  const rewriter = new HTMLRewriter();
  for (const [selector, attr] of SELECTORS) {
    rewriter.on(selector, {
      element(el) {
        const value = el.getAttribute(attr);
        if (value && value.startsWith("/")) el.setAttribute(attr, origin + value);
      },
    });
  }
  return rewriter.transform(response);
}
