// Compares two scans of the same site. Only pages scanned both times count, by path,
// so a staging copy can be compared with the live site.
const pathOf = (href) => {
  const { pathname, search } = new URL(href);
  return pathname.replace(/\/index\.(html?|php)$/i, '/') + search;
};

export function compareScans(before, after) {
  if (!Array.isArray(before?.pages) || !Array.isArray(before?.problems)) throw new Error('The earlier file is not an AccessFix scan.');
  const good = (scan) => new Set(scan.pages.filter((p) => !p.error).map((p) => pathOf(p.url)));
  const older = good(before);
  const shared = new Set([...good(after)].filter((path) => older.has(path)));
  const count = (scan, id) => scan.problems.find((p) => p.id === id)?.places.filter((place) => shared.has(pathOf(place.url))).length ?? 0;

  const all = new Map([...before.problems, ...after.problems].map((p) => [p.id, p]));
  const rows = [...all.values()]
    .map(({ id, title, severity }) => ({ id, title, severity, before: count(before, id), after: count(after, id) }))
    .filter((row) => row.before || row.after);
  const sum = (key) => rows.reduce((n, row) => n + row[key], 0);
  return { since: before.scannedAt, pages: shared.size, before: sum('before'), after: sum('after'), rows };
}
