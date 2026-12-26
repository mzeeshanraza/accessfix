import axe from 'axe-core';
import { chromium, devices } from 'playwright';
import { checkKeyboard, checkReflow, installHelpers, withMenusOpen } from './behaviour.js';
import { checkContent, checkTextSpacing } from './content.js';
import { normalise, pageKey, PageQueue, readSitemap } from './pages.js';
import { detectPlatform } from './platform.js';
import { contrastAdvice } from './suggest.js';

export const SEVERITIES = ['critical', 'serious', 'moderate', 'minor'];
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BOT_WALL = /just a moment|attention required|access denied|verify you are human|are you a robot/i;
const DESKTOP = { width: 1280, height: 900 };
const AT_ONCE = 3;

export async function scanSite(startUrl, { maxPages = 5, include = [], log = () => {} } = {}) {
  const browser = await chromium.launch();
  try {
    const shared = { bypassCSP: true, reducedMotion: 'reduce' };
    const desktop = await browser.newContext({ ...shared, viewport: DESKTOP });
    const phone = await browser.newContext({ ...devices['iPhone 13'], ...shared, defaultBrowserType: undefined });
    const queue = new PageQueue();
    const first = normalise(startUrl);
    queue.addFirst([first, ...include.map((path) => normalise(path, first)).filter((url) => url && url !== first)]);

    const site = { origin: null, platform: null };
    const pages = [];
    const problems = new Map();
    const advice = new Map();

    while (pages.length < maxPages) {
      // The first page goes alone: it decides the real address of the site and supplies the links.
      const batch = [];
      while (batch.length < (site.origin ? AT_ONCE : 1) && pages.length + batch.length < maxPages) {
        const url = queue.next();
        if (!url) break;
        batch.push(url);
      }
      if (!batch.length) break;
      const results = await Promise.all(batch.map((url) => scanPage({ url, desktop, phone, site, log })));
      for (const result of results) {
        if (result.error) {
          pages.push({ url: result.url, title: '', places: 0, review: [], error: result.error });
          continue;
        }
        if (pages.some((p) => pageKey(p.url) === pageKey(result.url))) continue;
        queue.markSeen(result.url);
        for (const item of result.found) addTo(problems, item, result.url);
        for (const item of result.advice) addTo(advice, item, result.url);
        pages.push({
          url: result.url, title: result.title, review: result.review, missingStyles: result.missingStyles,
          places: result.found.reduce((n, f) => n + f.places.length, 0),
        });
        for (const link of result.links) queue.add(link, site.origin);
      }
      if (pages.length === 1 && site.origin && maxPages > 1) {
        for (const link of await readSitemap(desktop.request, site.origin)) queue.add(link, site.origin);
      }
    }

    const sorted = [...problems.values()].sort(
      (a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || b.places.length - a.places.length,
    );
    return {
      version: 1, site: site.origin ?? new URL(startUrl).origin, scannedAt: new Date().toISOString(),
      platform: site.platform, pages, problems: sorted, advice: [...advice.values()],
    };
  } finally {
    await browser.close();
  }
}

function addTo(map, { places, ...details }, url) {
  const entry = map.get(details.id) ?? { ...details, places: [] };
  entry.screenshot ??= details.screenshot;
  entry.places.push(...places.map((place) => ({ url, ...place })));
  map.set(details.id, entry);
}

async function scanPage({ url, desktop, phone, site, log }) {
  log(`Scanning ${url}`);
  const page = await desktop.newPage();
  const failedStyles = new Set();
  const isStyle = (request) => request.resourceType() === 'stylesheet';
  page.on('requestfailed', (request) => { if (isStyle(request)) failedStyles.add(request.url()); });
  page.on('response', (reply) => { if (reply.status() >= 400 && isStyle(reply.request())) failedStyles.add(reply.url()); });
  try {
    await open(page, url);
    const title = await page.title();
    if (BOT_WALL.test(title)) throw new Error('The site showed a bot check instead of the page.');
    const finalUrl = normalise(page.url());
    const { origin } = new URL(finalUrl);
    site.origin ??= origin;
    if (origin !== site.origin) throw new Error('The page redirects to another site.');
    site.platform ??= await detectPlatform(page);

    const links = await page.$$eval('a[href]', (nodes) => nodes.map((a) => a.href));
    const collect = new Collector();
    await installHelpers(page);
    await prepareAxe(page);
    const first = await runAxe(page);
    await collect.axe(first.violations, page);
    const advice = await checkContent(page);
    advice.push(...(await checkTextSpacing(page)));
    collect.own(await checkKeyboard(page));
    collect.own(await checkReflow(page));
    await page.setViewportSize(DESKTOP);
    await withMenusOpen(page, async (name) => collect.axe((await runAxe(page)).violations, page, `after opening "${name}"`));
    await scanOnPhone(phone, finalUrl, collect);

    const missingStyles = failedStyles.size;
    if (missingStyles) log(`  warning: ${missingStyles} style file(s) did not load, so contrast and layout results may be wrong`);
    const review = first.incomplete.map((rule) => ({ id: rule.id, title: rule.help, count: rule.nodes.length }));
    return { url: finalUrl, title, links, found: collect.found, advice, review, missingStyles };
  } catch (error) {
    const message = explain(error.message);
    log(`  could not scan ${url}: ${message}`);
    return { url, error: message };
  } finally {
    await page.close();
  }
}

const NETWORK = [
  [/ERR_NAME_NOT_RESOLVED/, 'No website was found at this address. Check the spelling.'],
  [/ERR_SSL|ERR_CERT/, 'The site has a problem with its security certificate, or does not support https.'],
  [/ERR_INTERNET_DISCONNECTED/, 'This computer is not connected to the internet.'],
  [/ERR_CONNECTION|ERR_TUNNEL|ERR_EMPTY_RESPONSE|ERR_ADDRESS/, 'The site did not accept the connection.'],
  [/Timeout/, 'The site took more than 30 seconds to answer.'],
];
const explain = (message) => NETWORK.find(([pattern]) => pattern.test(message))?.[1] ?? message.split('\n')[0];

// Phones often get a different menu and layout. Only what was not already seen on a computer is added.
async function scanOnPhone(phone, url, collect) {
  const page = await phone.newPage();
  try {
    await open(page, url);
    await prepareAxe(page);
    await collect.axe((await runAxe(page)).violations, page, 'on a phone');
    await withMenusOpen(page, async (name) => collect.axe((await runAxe(page)).violations, page, `on a phone, after opening "${name}"`), 2);
  } finally {
    await page.close();
  }
}

async function open(page, url) {
  page.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  if (!response) throw new Error('The site did not answer.');
  if (response.status() >= 400) throw new Error(`The site answered with error ${response.status()}.`);
  await page.waitForLoadState('load', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(500);
}

async function prepareAxe(page) {
  // axe needs a copy of itself in every frame; a frame that refuses is skipped.
  for (const frame of page.frames()) {
    await Promise.race([frame.evaluate(axe.source), page.waitForTimeout(3000)]).catch(() => {});
  }
}

const runAxe = (page) => page.evaluate(
  (tags) => window.axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] }),
  WCAG_TAGS,
);

// Gathers the problems of one page and drops repeats of the same element.
class Collector {
  #rules = new Map();
  #seen = new Set();

  get found() {
    return [...this.#rules.values()];
  }

  own(items) {
    for (const item of items) this.#rules.set(item.id, item);
  }

  async axe(violations, page, when) {
    for (const rule of violations) {
      const fresh = rule.nodes.filter((node) => {
        const key = `${rule.id} ${node.target.flat().join(' ')}`;
        return !this.#seen.has(key) && this.#seen.add(key);
      });
      if (!fresh.length) continue;
      const item = this.#rules.get(rule.id) ?? {
        id: rule.id, severity: rule.impact ?? 'moderate', title: rule.help, description: rule.description,
        helpUrl: rule.helpUrl, wcag: wcagNumbers(rule.tags), places: [],
      };
      item.places.push(...fresh.map((node) => ({
        selector: node.target.flat().join(' '),
        html: node.html.slice(0, 400),
        when,
        ...(rule.id === 'color-contrast' ? contrastAdvice(node) : {}),
      })));
      item.screenshot ??= await photograph(page, fresh);
      this.#rules.set(rule.id, item);
    }
  }
}

// "wcag143" -> "1.4.3", "wcag1410" -> "1.4.10"
export function wcagNumbers(tags) {
  return tags.map((tag) => /^wcag(\d)(\d)(\d+)$/.exec(tag)).filter(Boolean).map((m) => m.slice(1).join('.'));
}

// Picture of the first visible example, with the element outlined.
async function photograph(page, nodes) {
  const screen = page.viewportSize();
  for (const node of nodes.slice(0, 3)) {
    if (node.target.length !== 1 || typeof node.target[0] !== 'string') continue;
    if (/^(html|body|head|meta)\b[^ ]*$/.test(node.target[0])) return undefined;
    try {
      const element = page.locator(node.target[0]).first();
      await element.scrollIntoViewIfNeeded({ timeout: 1000 });
      const box = await element.boundingBox({ timeout: 1000 });
      if (!box || box.width < 4 || box.height < 4) continue;
      const pad = 48;
      const x = Math.max(0, box.x - pad);
      const y = Math.max(0, box.y - pad);
      const clip = {
        x,
        y,
        width: Math.min(screen.width - x, box.width + pad * 2, 900),
        height: Math.min(screen.height - y, box.height + pad * 2, 420),
      };
      if (clip.width < 10 || clip.height < 10) continue;
      const before = await element.evaluate((el) => {
        const old = el.getAttribute('style');
        el.style.setProperty('outline', '3px solid #d0021b', 'important');
        el.style.setProperty('outline-offset', '3px', 'important');
        return old;
      });
      try {
        const image = await page.screenshot({ clip, type: 'jpeg', quality: 75, scale: 'css', timeout: 5000 });
        return `data:image/jpeg;base64,${image.toString('base64')}`;
      } finally {
        await element.evaluate((el, old) => (old === null ? el.removeAttribute('style') : el.setAttribute('style', old)), before);
      }
    } catch {
      // Element is hidden or moved: try the next example.
    }
  }
  return undefined;
}

export async function makePdf(html) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.setContent(html);
    return await page.pdf({ format: 'Letter', tagged: true, outline: true, margin: { top: '16mm', bottom: '16mm', left: '12mm', right: '12mm' } });
  } finally {
    await browser.close();
  }
}
