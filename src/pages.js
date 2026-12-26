// Finding the pages of a site and choosing which ones to scan.
const NOT_A_PAGE = /\.(pdf|jpe?g|png|gif|svg|webp|zip|mp4|mp3|docx?|xlsx?|css|js|xml|ico)$/i;
// Links that could change something (empty a cart, sign out) are never followed.
const CHANGES_STATE = /log-?out|sign-?out|delete|remove|add-to-cart|cart\/(add|change|clear)|unsubscribe/i;
const MAX_FROM_SITEMAP = 2000;

// Turns what a person types into an address: "example.com" or "localhost:3000". Throws if it is not one.
export function readAddress(text) {
  if (/^https?:\/\//i.test(text)) return new URL(text).href;
  const local = /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(text);
  return new URL(`${local ? 'http' : 'https'}://${text}`).href;
}

export function normalise(href, base) {
  try {
    const url = new URL(href, base);
    if (!/^https?:$/.test(url.protocol)) return null;
    url.hash = '';
    return url.href;
  } catch {
    return null;
  }
}

// Two addresses with the same key are the same page: "/" and "/index.html", or with tracking tags.
export function pageKey(href) {
  const url = new URL(href);
  url.pathname = url.pathname.replace(/\/index\.(html?|php)$/i, '/');
  for (const name of [...url.searchParams.keys()]) if (/^utm_|^(fbclid|gclid|ref)$/i.test(name)) url.searchParams.delete(name);
  return url.href;
}

// "/products/red-candle" and "/products/blue-candle" are the same kind of page and share a template.
export function pageKind(href) {
  const parts = new URL(pageKey(href)).pathname.split('/').filter(Boolean);
  return parts.length < 2 ? `/${parts[0] ?? ''}` : `/${parts[0]}/${'*/'.repeat(parts.length - 1)}`;
}

export class PageQueue {
  #waiting = [];
  #seen = new Set();
  #kinds = new Map();

  add(href, origin) {
    const url = normalise(href);
    if (!url) return;
    const { origin: own, pathname } = new URL(url);
    if ((origin && own !== origin) || NOT_A_PAGE.test(pathname) || CHANGES_STATE.test(url)) return;
    if (this.#seen.has(pageKey(url))) return;
    this.#seen.add(pageKey(url));
    this.#waiting.push(url);
  }

  // Pages the user asked for by name skip the filters above.
  addFirst(urls) {
    for (const url of urls) this.#seen.add(pageKey(url));
    this.#waiting.unshift(...urls);
  }

  markSeen(url) {
    this.#seen.add(pageKey(url));
  }

  // Takes the page whose kind has been scanned least, so 5 pages means 5 templates, not 5 products.
  next() {
    if (!this.#waiting.length) return null;
    const count = (url) => this.#kinds.get(pageKind(url)) ?? 0;
    let best = 0;
    for (let i = 1; i < this.#waiting.length; i++) if (count(this.#waiting[i]) < count(this.#waiting[best])) best = i;
    const [url] = this.#waiting.splice(best, 1);
    this.#kinds.set(pageKind(url), count(url) + 1);
    return url;
  }
}

export async function readSitemap(request, origin) {
  const get = async (url) => {
    if (normalise(url) === null || new URL(url).origin !== origin) return '';
    try {
      const reply = await request.get(url, { timeout: 8000 });
      return reply.ok() ? await reply.text() : '';
    } catch {
      return '';
    }
  };
  const robots = await get(`${origin}/robots.txt`);
  const listed = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  const files = listed.length ? listed.slice(0, 3) : [`${origin}/sitemap.xml`];
  const pages = [];
  for (let i = 0; i < files.length && i < 8 && pages.length < MAX_FROM_SITEMAP; i++) {
    const xml = await get(files[i]);
    const found = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/g)].map((m) => m[1].replaceAll('&amp;', '&'));
    (/<sitemapindex/.test(xml) ? files : pages).push(...found);
  }
  return pages.slice(0, MAX_FROM_SITEMAP);
}
