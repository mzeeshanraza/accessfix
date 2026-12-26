// Works out the exact change for a single place on the page.
const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

export function contrast(a, b) {
  const light = (hex) => {
    const [r, g, bl] = toRgb(hex).map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// The closest shade of the same colour that is readable on this background.
export function readableColour(text, background, needed) {
  if (![text, background].every((c) => /^#[0-9a-f]{6}$/i.test(c))) return null;
  const from = toRgb(text);
  for (let step = 0; step <= 100; step++) {
    for (const end of [0, 255]) {
      const colour = toHex(from.map((v) => v + ((end - v) * step) / 100));
      if (contrast(colour, background) >= needed) return colour;
    }
  }
  return null;
}

export function contrastAdvice(node) {
  const data = [...(node.any ?? []), ...(node.all ?? [])].find((check) => check.id === 'color-contrast')?.data;
  if (!data?.contrastRatio) return null;
  const needed = parseFloat(data.expectedContrastRatio);
  const better = readableColour(data.fgColor, data.bgColor, needed);
  // Cut, never round up: 4.49 must not read as 4.5.
  const ratio = better && Math.floor(contrast(better, data.bgColor) * 10) / 10;
  return {
    detail: `Text ${data.fgColor} on ${data.bgColor} has contrast ${data.contrastRatio}:1. It needs ${needed}:1.`,
    change: better ? `Change the text color to ${better} (${ratio}:1).` : undefined,
    colours: `${data.fgColor}${data.bgColor}`,
  };
}

// Places with the same signature come from the same bit of theme code, so one edit fixes them all.
export function signature(place) {
  const open = /^<([a-z0-9-]+)([^>]*)/i.exec(place.html ?? '');
  if (!open) return place.selector.replace(/\d+/g, '#');
  const classes = (/\bclass="([^"]*)"/i.exec(open[2])?.[1] ?? '').split(/\s+/).filter(Boolean)
    .map((name) => name.replace(/\d+/g, '#')).sort().join('.');
  const where = classes ? '' : place.selector.replace(/:nth-[a-z-]+\([^)]*\)/g, '').replace(/#[\w\\-]*\d[\w\\-]*/g, '#').replace(/\d+/g, '#');
  return [open[1].toLowerCase(), classes, where, place.colours ?? ''].join('|');
}

export function groupPlaces(places) {
  const groups = new Map();
  for (const place of places) {
    const key = signature(place);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(place);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length);
}
