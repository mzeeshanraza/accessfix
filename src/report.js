import { ADVICE, GUIDES } from './guides.js';
import { groupPlaces } from './suggest.js';

const LEVELS = {
  critical: 'Blocks people',
  serious: 'Very hard to use',
  moderate: 'Gets in the way',
  minor: 'Small annoyance',
};
const MAX_GROUPS = 12;

// Everything below comes from the scanned site, so nothing goes in unescaped.
export const esc = (text = '') =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function renderReport(result, { brand, contact, comparison } = {}) {
  const { problems, pages } = result;
  const scanned = pages.filter((p) => !p.error);
  const failed = pages.filter((p) => p.error);
  const host = new URL(result.site).host;
  const date = new Date(result.scannedAt).toLocaleDateString('en-US', { dateStyle: 'long' });
  const places = problems.reduce((n, p) => n + p.places.length, 0);
  const edits = problems.reduce((n, p) => n + groupPlaces(p.places).length, 0);
  const { platform, advice = [] } = result;
  const review = new Map();
  for (const page of scanned) for (const r of page.review) review.set(r.title, (review.get(r.title) ?? 0) + r.count);

  let summary;
  if (!scanned.length) summary = 'No page could be scanned, so this report says nothing about the site yet.';
  else if (!problems.length) summary = `The automatic checks found no problems on ${plural(scanned.length, 'page')}. The checks by hand below still need doing.`;
  else summary = `We found ${plural(problems.length, 'kind')} of problem in ${plural(places, 'place')} on ${plural(scanned.length, 'page')}.${edits < places ? ` Many share the same code, so it is about ${plural(edits, 'edit')}.` : ''}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Accessibility report for ${esc(host)}</title>
<style>${CSS}</style>
</head>
<body>
<header>
  ${brand ? `<p class="brand">${esc(brand)}</p>` : ''}
  <h1>Accessibility report for ${esc(host)}</h1>
  <p class="lead">${esc(summary)}</p>
  <p class="meta">${esc(date)}. Checked against WCAG 2.2 A and AA rules, on a computer and a phone screen.${platform?.name ? ` The site is built with ${esc(platform.name)}.` : ''}</p>
  ${scanned.some((p) => p.missingStyles) ? '<p class="warning"><strong>Check this scan again.</strong> Some style files did not load, so results about contrast, focus and layout may be wrong.</p>' : ''}
</header>
<main>
${comparison ? progress(comparison) : ''}
${platform?.widget ? `<section aria-labelledby="widget">
  <h2 id="widget">An accessibility widget is installed</h2>
  <p>This site loads ${esc(platform.widget)}. The problems below were found with it running, so they still need fixing in the site's own code.</p>
</section>` : ''}
${problems.length ? `<section aria-labelledby="overview">
  <h2 id="overview">Fix in this order</h2>
  <table>
    <thead><tr><th scope="col">Problem</th><th scope="col">How bad</th><th scope="col" class="num">Places</th></tr></thead>
    <tbody>${problems.map((p, i) => `
      <tr><td><a href="#p${i + 1}">${esc(titleOf(p))}</a></td><td>${level(p)}</td><td class="num">${p.places.length}</td></tr>`).join('')}
    </tbody>
  </table>
</section>
<section aria-labelledby="details">
  <h2 id="details">The problems and their fixes</h2>
  ${platform?.tip ? `<p><strong>Where to make changes in ${esc(platform.name)}.</strong> ${esc(platform.tip)}</p>` : ''}
  ${problems.map(problem).join('\n')}
</section>` : ''}
${advice.length ? `<section aria-labelledby="advice">
  <h2 id="advice">Worth a look</h2>
  <p>These may or may not be problems. A person has to decide, so they are not counted above.</p>
  ${advice.map((item) => `<h3>${esc(ADVICE[item.id].title)}</h3>
  <p>${esc(ADVICE[item.id].text)}</p>
  ${placeList(item.places)}`).join('\n')}
</section>` : ''}
<section aria-labelledby="manual">
  <h2 id="manual">Still to check by hand</h2>
  <p>Automatic checks find only part of the problems. A person should also:</p>
  <ul>
    <li>Buy something from start to finish with only the keyboard.</li>
    <li>Do the same with a screen reader (NVDA on Windows, VoiceOver on Mac and iPhone).</li>
    <li>Read each image description and confirm it matches the picture.</li>
    <li>Submit forms with mistakes and confirm the error is clear and announced.</li>
    <li>Confirm videos have correct captions.</li>
  </ul>
  ${review.size ? `<p>The scan was also unsure about these:</p>
  <ul>${[...review].map(([title, n]) => `<li>${esc(title)} (${plural(n, 'place')})</li>`).join('')}</ul>` : ''}
</section>
<section aria-labelledby="pages">
  <h2 id="pages">Pages scanned</h2>
  <ul class="pages">${scanned.map((p) => `<li><span class="url">${esc(p.url)}</span> (${plural(p.places, 'place')} to fix)</li>`).join('')}</ul>
  ${failed.length ? `<h3>Could not be scanned</h3><ul class="pages">${failed.map((p) => `<li><span class="url">${esc(p.url)}</span>: ${esc(p.error)}</li>`).join('')}</ul>` : ''}
</section>
</main>
<footer>
  ${contact ? `<p>Questions: ${esc(contact)}</p>` : ''}
  <p>This report is a technical check, not legal advice. It does not certify that the site meets the ADA or any other law.</p>
</footer>
</body>
</html>
`;
}

const titleOf = (p) => GUIDES[p.id]?.title ?? p.title;
const level = (p) => `<span class="level ${esc(p.severity)}">${LEVELS[p.severity]}</span>`;

function problem(p, index) {
  const guide = GUIDES[p.id];
  return `<article id="p${index + 1}">
    <h3>${index + 1}. ${esc(titleOf(p))}</h3>
    <p class="tags">${level(p)}${p.wcag.length ? ` <span>WCAG ${esc(p.wcag.join(', '))}</span>` : ''}</p>
    <p>${esc(guide?.impact ?? `${p.description}.`)}</p>
    ${p.screenshot ? `<figure><img src="${esc(p.screenshot)}" alt="Example from the site, outlined in red"><figcaption>One example, outlined in red</figcaption></figure>` : ''}
    <h4>How to fix it</h4>
    ${guide ? `<p>${esc(guide.fix)}</p><pre tabindex="0"><code>${esc(guide.code)}</code></pre>` : `<p><a href="${esc(p.helpUrl)}">Read the fix for this rule</a></p>`}
    ${changes(p)}
    ${placeList(p.places)}
  </article>`;
}

// The exact edits, when the scan could work them out.
function changes(p) {
  const list = [...new Set(p.places.filter((place) => place.change).map((place) => `${place.detail} ${place.change}`))];
  return list.length ? `<p>On this site:</p><ul>${list.slice(0, 8).map((text) => `<li>${esc(text)}</li>`).join('')}</ul>` : '';
}

function placeList(places) {
  const groups = groupPlaces(places);
  const label = places.length === 1 ? 'Show the place'
    : `Show the ${places.length} places${groups.length < places.length ? ` (about ${plural(groups.length, 'edit')})` : ''}`;
  return `<details>
      <summary>${label}</summary>
      <ol>${groups.slice(0, MAX_GROUPS).map((group) => {
    const [first] = group;
    const pages = new Set(group.map((place) => place.url)).size;
    return `<li>
        ${group.length > 1 ? `<p><strong>One edit, ${group.length} places</strong>${pages > 1 ? ` on ${pages} pages` : ''}. For example:</p>` : ''}
        <p class="url">${esc(first.url)}${first.when ? `, ${esc(first.when)}` : ''}</p>
        ${first.detail ? `<p>${esc(first.detail)}</p>` : ''}
        ${first.html ? `<pre tabindex="0"><code>${esc(first.html)}</code></pre>` : ''}</li>`;
  }).join('')}</ol>
      ${groups.length > MAX_GROUPS ? '<p>The rest are in the JSON file.</p>' : ''}
    </details>`;
}

function progress(c) {
  const since = new Date(c.since).toLocaleDateString('en-US', { dateStyle: 'long' });
  if (!c.pages) return `<section aria-labelledby="progress"><h2 id="progress">Since the last scan</h2><p>No page was scanned both times, so there is nothing to compare.</p></section>`;
  const status = ({ before, after }) => (after === 0 ? 'Fixed' : before === 0 ? 'New' : after < before ? 'Better' : after > before ? 'Worse' : 'Same');
  return `<section aria-labelledby="progress">
  <h2 id="progress">Since the last scan</h2>
  <p>On ${esc(since)} there were ${plural(c.before, 'place')} to fix. Now there ${c.after === 1 ? 'is' : 'are'} ${c.after}. This compares the ${plural(c.pages, 'page')} scanned both times.</p>
  ${c.rows.length ? `<table>
    <thead><tr><th scope="col">Problem</th><th scope="col" class="num">Before</th><th scope="col" class="num">Now</th><th scope="col" class="state">Result</th></tr></thead>
    <tbody>${c.rows.map((row) => `
      <tr><td>${esc(titleOf(row))}</td><td class="num">${row.before}</td><td class="num">${row.after}</td><td class="state"><span class="level ${status(row).toLowerCase()}">${status(row)}</span></td></tr>`).join('')}
    </tbody>
  </table>` : ''}
</section>`;
}

const CSS = `
:root{--ink:#14202e;--soft:#4b5866;--line:#d5dce3;--wash:#f3f6f9;--blue:#1a4fd6}
*{box-sizing:border-box}
body{margin:0;font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:#fff}
header,main,footer{max-width:820px;margin:0 auto;padding:0 24px}
header{padding-top:56px;padding-bottom:28px;border-bottom:3px solid var(--ink)}
.brand{font-weight:700;margin:0 0 28px}
h1{font-size:clamp(28px,5vw,42px);line-height:1.15;letter-spacing:-.02em;margin:0 0 16px;overflow-wrap:anywhere}
.lead{font-size:21px;line-height:1.45;margin:0 0 12px}
.meta,figcaption,footer{color:var(--soft);font-size:15px}
section{margin:48px 0}
.warning{background:#ffeeb5;color:#3d3000;padding:12px 14px;border-radius:4px}
h2{font-size:26px;letter-spacing:-.01em;margin:0 0 16px}
h3{font-size:21px;margin:0 0 8px}
h4{font-size:17px;margin:20px 0 4px}
p{margin:0 0 12px}
a{color:var(--blue)}
:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:10px 12px 10px 0;border-bottom:1px solid var(--line);vertical-align:top}
.num{text-align:right;font-variant-numeric:tabular-nums}
tr>:last-child{padding-right:0}
.level{display:inline-block;font-size:14px;font-weight:600;padding:1px 9px;border-radius:4px;white-space:nowrap}
.critical{background:#a3121f;color:#fff}
.serious{background:#ffd9c7;color:#6e2200}
.moderate{background:#ffeeb5;color:#524000}
.minor{background:#e3e9ef;color:#2b3947}
.fixed,.better{background:#cdeedb;color:#0c4a2b}
.new,.worse{background:#a3121f;color:#fff}
.same{background:#e3e9ef;color:#2b3947}
.state{text-align:right;padding-right:0}
.tags span+span{margin-left:8px;color:var(--soft);font-size:15px}
article{padding:28px 0;border-top:1px solid var(--line)}
figure{margin:16px 0}
img{display:block;max-width:100%;height:auto;border:1px solid var(--line)}
figcaption{margin-top:6px}
pre{background:var(--wash);padding:12px 14px;overflow-x:auto;font-size:14px;line-height:1.5;border-radius:4px;margin:0 0 12px}
code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
summary{cursor:pointer;color:var(--blue);padding:4px 0}
.url{overflow-wrap:anywhere}
footer{padding-top:20px;padding-bottom:56px;border-top:1px solid var(--line)}
@media (max-width:480px){th,td{padding-right:8px;font-size:15px}.level{white-space:normal}}
@page{size:Letter}
@media print{*{print-color-adjust:exact;-webkit-print-color-adjust:exact}h2,h3,h4{break-after:avoid}tr{break-inside:avoid}header{padding-top:0}section{margin:28px 0}body{font-size:11pt}article,figure{break-inside:avoid}details{display:none}pre{white-space:pre-wrap}}
`;
