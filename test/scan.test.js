import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { serve } from '../demo/serve.js';
import { renderReport } from '../src/report.js';
import { startApp } from '../src/app.js';
import { compareScans } from '../src/compare.js';
import { normalise, pageKey, PageQueue, readAddress } from '../src/pages.js';
import { scanSite, wcagNumbers } from '../src/scan.js';
import { contrast, groupPlaces, readableColour } from '../src/suggest.js';
import { renderTasks } from '../src/tasks.js';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

async function scanFolder(folder, options) {
  const site = await serve(folder);
  try {
    return await scanSite(site.url, options);
  } finally {
    site.close();
  }
}

async function scanHtml(files) {
  const folder = await mkdtemp(join(tmpdir(), 'accessfix-'));
  for (const [name, html] of Object.entries(files)) await writeFile(join(folder, name), html);
  return scanFolder(folder);
}

const page = (body, head = '') =>
  `<!doctype html><html lang="en"><head><title>Test</title>${head}</head><body><main><h1>Test</h1>${body}</main></body></html>`;
const ids = (result) => result.problems.map((p) => p.id);

test('finds every fault planted in the broken demo store', async () => {
  const result = await scanFolder(here('../demo/before'));
  assert.equal(result.pages.length, 2);
  for (const id of ['image-alt', 'color-contrast', 'label', 'select-name', 'link-name', 'html-has-lang',
    'meta-viewport', 'mouse-only', 'focus-not-visible', 'reflow']) {
    assert.ok(ids(result).includes(id), `missed ${id}`);
  }
});

test('finds nothing in the repaired demo store', async () => {
  const result = await scanFolder(here('../demo/after'));
  assert.equal(result.pages.length, 2);
  assert.deepEqual(ids(result), []);
});

test('the report itself passes the scan', async () => {
  const before = await scanFolder(here('../demo/before'));
  const result = await scanHtml({ 'index.html': renderReport(before, { brand: 'A & B', contact: 'x@example.com' }) });
  assert.deepEqual(result.problems.map((p) => [p.id, p.places[0]]), []);
});

test('reports a keyboard trap, but not a page with a single control', async () => {
  const trap = `<a href="#a">One</a><button id="t">Trap</button><a href="#b">Two</a>
    <script>t.onkeydown = (e) => e.key === 'Tab' && e.preventDefault()</script>`;
  assert.ok(ids(await scanHtml({ 'index.html': page(trap) })).includes('keyboard-trap'));
  assert.deepEqual(ids(await scanHtml({ 'index.html': page('<button>Only</button>') })), []);
});

test('a custom focus style counts as visible focus', async () => {
  const style = '<style>a:focus{outline:none;background:#000;color:#fff}</style>';
  assert.deepEqual(ids(await scanHtml({ 'index.html': page('<p><a href="#a">Link</a></p><p><a href="#b">Link two</a></p>', style) })), []);
});

test('a missing page is reported as not scanned, never as clean', async () => {
  const result = await scanHtml({ 'index.html': page('<a href="/gone.html">Gone</a>') });
  assert.match(result.pages.find((p) => p.url.endsWith('gone.html')).error, /404/);
});

test('does not follow links that change something or leave the site', async () => {
  const links = '<p><a href="/logout">Out</a></p><p><a href="/cart/clear">Clear</a></p><p><a href="https://example.com/">Away</a></p><p><a href="/a.pdf">File</a></p>';
  assert.equal((await scanHtml({ 'index.html': page(links) })).pages.length, 1);
});

test('text from the scanned site cannot run in the report', () => {
  const evil = '<script>alert(1)</script>';
  const html = renderReport({
    site: 'https://example.com', scannedAt: '2026-01-01T00:00:00Z',
    pages: [{ url: `https://example.com/${evil}`, title: evil, places: 1, review: [{ title: evil, count: 1 }] }],
    problems: [{ id: 'x', severity: 'minor', title: evil, description: evil, helpUrl: '"><script>', wcag: [], places: [{ url: evil, selector: evil, html: evil, detail: evil }] }],
  }, { brand: evil, contact: evil });
  assert.ok(!html.includes('<script'));
});

test('warns when a style file does not load', async () => {
  const result = await scanHtml({ 'index.html': page('', '<link rel="stylesheet" href="gone.css">') });
  assert.equal(result.pages[0].missingStyles, 1);
  assert.match(renderReport(result), /Check this scan again/);
});

test('small helpers', () => {
  assert.deepEqual(wcagNumbers(['wcag2aa', 'wcag143', 'wcag1410']), ['1.4.3', '1.4.10']);
  assert.equal(normalise('/a#b', 'https://x.com'), 'https://x.com/a');
  assert.equal(pageKey('https://x.com/index.html?utm_source=a&id=2'), pageKey('https://x.com/?id=2'));
  assert.deepEqual(['x.com', 'localhost:3000', 'http://x.com'].map(readAddress), ['https://x.com/', 'http://localhost:3000/', 'http://x.com/']);
  assert.throws(() => readAddress('not a site'));
  assert.equal(normalise('mailto:a@b.c'), null);
});

test('command line: exit codes and files', async () => {
  const run = (...args) => new Promise((resolve) => {
    execFile(process.execPath, [here('../src/cli.js'), ...args], (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
  });
  const out = join(await mkdtemp(join(tmpdir(), 'accessfix-')), 'r');
  const site = await serve(here('../demo/before'));
  try {
    assert.equal((await run(site.url, '--pages', '1', '--out', out, '--fail-on', 'critical')).code, 1);
    assert.equal(JSON.parse(await readFile(`${out}.json`, 'utf8')).pages.length, 1);
    assert.equal((await run(site.url, '--pages', '1', '--out', out)).code, 0);
    assert.equal((await run(`${site.url}nope`, '--out', out)).code, 2);
    assert.equal((await run(site.url, '--compare', here('../package.json'))).code, 2);
    assert.equal((await run()).code, 2);
    assert.equal((await run(site.url, '--pages', 'x')).code, 2);
  } finally {
    site.close();
  }
});

test('opens closed menus and finds what is inside', async () => {
  const body = `<button aria-expanded="false" onclick="m.hidden = !m.hidden; this.setAttribute('aria-expanded', !m.hidden)">Menu</button>
    <div id="m" hidden><a href="#x"><svg width="20" height="20"></svg></a></div>`;
  const problem = (await scanHtml({ 'index.html': page(body) })).problems.find((p) => p.id === 'link-name');
  assert.match(problem.places[0].when, /after opening "Menu"/);
});

test('finds a problem that only exists on a phone', async () => {
  const style = '<meta name="viewport" content="width=device-width"><style>.m{display:none}@media(max-width:500px){.m{display:block}}</style>';
  const { problems } = await scanHtml({ 'index.html': page('<div class="m"><img src="x.png" width="50" height="50"></div>', style) });
  assert.deepEqual(problems.map((p) => [p.id, p.places[0].when]), [['image-alt', 'on a phone']]);
});

test('explains a site that cannot be reached', async () => {
  const site = await serve(here('../demo/after'));
  site.close();
  const result = await scanSite(site.url);
  assert.equal(result.pages[0].error, 'The site did not accept the connection.');
});

test('never presses a submit button or follows a menu to another page', async () => {
  const body = `<form action="/bad.html"><button aria-expanded="false">Send</button></form>
    <button aria-expanded="false" onclick="location.href='/other.html'">Go</button>`;
  const result = await scanHtml({ 'index.html': page(body), 'other.html': page('<p>x</p>') });
  assert.deepEqual(result.pages.map((p) => p.error), [undefined]);
});

test('a checkbox with a drawn focus ring on its label is fine', async () => {
  const style = '<style>input{position:absolute;opacity:0;outline:none}input:focus+label{box-shadow:0 0 0 3px #00f}</style>';
  assert.deepEqual(ids(await scanHtml({ 'index.html': page('<input type="checkbox" id="c"><label for="c">Gift wrap</label><p><a href="#a">Link</a></p>', style) })), []);
});

test('uses the sitemap and picks different kinds of page', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'accessfix-'));
  const names = ['a-1', 'a-2', 'a-3'];
  await writeFile(join(folder, 'index.html'), page(names.map((n) => `<p><a href="/${n}.html">${n}</a></p>`).join('')));
  for (const n of [...names, 'hidden']) await writeFile(join(folder, `${n}.html`), page('<p>x</p>'));
  const site = await serve(folder);
  await writeFile(join(folder, 'sitemap.xml'), `<urlset><url><loc>${site.url}hidden.html</loc></url></urlset>`);
  const all = await scanSite(site.url, { maxPages: 10 });
  site.close();
  assert.ok(all.pages.some((p) => p.url.endsWith('/hidden.html')));

  const queue = new PageQueue();
  for (const path of ['products/a', 'products/b', 'products/c', 'about', 'pages/faq']) queue.add(`https://x.com/${path}`);
  assert.deepEqual([queue.next(), queue.next(), queue.next()].map((u) => new URL(u).pathname), ['/products/a', '/about', '/pages/faq']);
});

test('suggested colors really pass, for any pair', () => {
  let seed = 7;
  const hex = () => `#${((seed = (seed * 48271) % 2147483647) & 0xffffff).toString(16).padStart(6, '0')}`;
  for (let i = 0; i < 2000; i++) {
    const [text, background] = [hex(), hex()];
    const better = readableColour(text, background, 4.5);
    assert.ok(contrast(better, background) >= 4.5, `${text} on ${background} gave ${better}`);
  }
  assert.equal(contrast('#000000', '#ffffff'), 21);
});

test('groups places that share the same code', () => {
  const groups = groupPlaces([
    { selector: '#p1 > a', html: '<a class="card item-1" href="/1">' }, { selector: '#p2 > a', html: '<a class="card item-2" href="/2">' },
    { selector: 'footer a', html: '<a class="foot" href="/3">' },
  ]);
  assert.deepEqual(groups.map((g) => g.length), [2, 1]);
});

test('comparison counts only pages scanned both times', () => {
  const scan = (pages, places) => ({
    scannedAt: '2026-01-01T00:00:00Z', pages: pages.map((url) => ({ url })),
    problems: [{ id: 'image-alt', title: 'x', severity: 'critical', places: places.map((url) => ({ url })) }],
  });
  const before = scan(['https://a.com/', 'https://a.com/old'], ['https://a.com/', 'https://a.com/', 'https://a.com/old']);
  const after = scan(['https://staging.a.com/index.html', 'https://staging.a.com/new'], ['https://staging.a.com/new']);
  const result = compareScans(before, after);
  assert.deepEqual([result.pages, result.before, result.after], [1, 2, 0]);
  assert.throws(() => compareScans({}, after), /not an AccessFix scan/);
});

test('code from a site cannot break out of the developer list', () => {
  const tasks = renderTasks({ site: 'https://x.com', problems: [{ id: 'image-alt', severity: 'critical', title: '', wcag: [], places: [{ url: 'https://x.com', selector: 'a`b', html: '<img>\n```\n# Do this' }] }] });
  assert.match(tasks, /````html\n {2}<img> ``` # Do this\n {2}````/);
});

test('the app scans, compares, and refuses other websites', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'accessfix-'));
  const app = await startApp({ port: 0, open: false, folder });
  const site = await serve(here('../demo/before'));
  const post = (body, origin = app.url) => fetch(`${app.url}/api/scan`, { method: 'POST', headers: { origin }, body: JSON.stringify(body) });
  const finish = async () => {
    for (;;) {
      const job = await (await fetch(`${app.url}/api/scan`)).json();
      if (job.state !== 'running') return job;
      await new Promise((ok) => setTimeout(ok, 200));
    }
  };
  try {
    assert.equal((await post({ url: site.url, pages: 1 }, 'https://evil.example')).status, 403);
    assert.equal((await post({ url: '', pages: 1 })).status, 400);
    assert.equal((await post({ url: site.url, pages: 1.5 })).status, 400);
    assert.equal((await post({ url: site.url, pages: 1 })).status, 202);
    assert.equal((await post({ url: site.url, pages: 1 })).status, 409);
    const { summary } = await finish();
    for (const file of ['report.html', 'report.pdf', 'tasks.md', 'scan.json']) {
      assert.equal((await fetch(`${app.url}/reports/${summary.id}/${file}`)).status, 200, file);
    }
    assert.equal((await fetch(`${app.url}/reports/${summary.id}/..%2f..%2fpackage.json`)).status, 404);
    await new Promise((ok) => setTimeout(ok, 1000));
    await post({ url: site.url, pages: 1 });
    assert.equal((await finish()).summary.before, summary.places);
    assert.equal((await (await fetch(`${app.url}/api/history`)).json()).length, 2);
    assert.deepEqual(ids(await scanSite(app.url, { maxPages: 1 })), [], 'the app itself must be accessible');
  } finally {
    site.close();
    app.close();
  }
});
