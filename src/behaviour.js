// Checks that need a real browser: using the page with the Tab key and on a narrow screen.

// Gives every check the same way to point at an element.
export async function installHelpers(page) {
  await page.evaluate(() => {
    window.__accessfixPath = (el) => {
      if (el.id) return `#${CSS.escape(el.id)}`;
      const path = [];
      for (let node = el; node && node !== document.body && path.length < 4; node = node.parentElement) {
        if (node !== el && node.id) {
          path.unshift(`#${CSS.escape(node.id)}`);
          break;
        }
        const same = node.parentElement ? [...node.parentElement.children].filter((c) => c.tagName === node.tagName) : [];
        path.unshift(node.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(node) + 1})` : ''));
      }
      return path.join(' > ');
    };
  });
}

const MAX_TABS = 80;

export async function checkKeyboard(page) {
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important}' });
  await page.evaluate(() => {
    const PROPS = ['outlineWidth', 'outlineStyle', 'outlineColor', 'boxShadow', 'backgroundImage', 'position', 'left', 'top', 'clipPath', 'width', 'borderTopColor', 'borderTopWidth',
      'borderBottomColor', 'borderBottomWidth', 'backgroundColor', 'color', 'textDecorationLine', 'transform', 'opacity'];
    const look = (el) => {
      const read = (node, pseudo) => {
        const style = getComputedStyle(node, pseudo);
        const values = PROPS.map((p) => style[p]);
        if (style.outlineStyle === 'none') values[0] = values[2] = '';
        return values.join('|');
      };
      const parts = [read(el), read(el, '::before'), read(el, '::after')];
      // Custom checkboxes draw their focus ring on the label or the element next to them.
      const near = [el.parentElement, el.nextElementSibling, ...(el.labels ?? [])].filter(Boolean);
      for (const other of near) parts.push(read(other), read(other, '::before'), read(other, '::after'));
      return parts.join('~');
    };
    const describe = window.__accessfixPath;
    document.activeElement?.blur?.();
    window.scrollTo(0, 0);
    const resting = new Map();
    for (const el of document.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')) resting.set(el, look(el));
    window.__accessfix = { look, describe, resting, ids: new Map() };
  });

  const noFocus = [];
  const trapped = [];
  const visited = new Set();
  let previous = null;
  let repeats = 0;
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab');
    const step = await page.evaluate(() => {
      const { look, describe, resting, ids } = window.__accessfix;
      const el = document.activeElement;
      if (!el || el === document.body || el === document.documentElement) return null;
      if (!ids.has(el)) ids.set(el, ids.size);
      const before = resting.get(el);
      return {
        id: ids.get(el),
        frame: el.tagName === 'IFRAME',
        changed: before === undefined || before !== look(el),
        selector: describe(el),
        html: el.outerHTML.slice(0, 400),
      };
    });
    if (!step) break;
    if (step.frame) {
      visited.add(step.id);
      previous = step.id;
      continue;
    }
    if (step.id === previous) {
      if (++repeats === 3) {
        // The only control on a page also keeps focus, and that is not a trap.
        const others = await page.evaluate(() => [...window.__accessfix.resting.keys()].filter((el) => el.tabIndex >= 0 && !el.disabled && el.checkVisibility()).length);
        if (others > 1) trapped.push({ selector: step.selector, html: step.html });
        break;
      }
      continue;
    }
    if (visited.has(step.id)) break;
    repeats = 0;
    previous = step.id;
    visited.add(step.id);
    if (!step.changed) noFocus.push({ selector: step.selector, html: step.html });
  }

  const mouseOnly = await page.evaluate(() => {
    const native = 'a[href],button,input,select,textarea,summary,label,[tabindex],[contenteditable]';
    return [...document.querySelectorAll('[onclick]')]
      .filter((el) => !el.matches(native) && !el.closest('a[href],button,label') && !el.querySelector(native) && el.checkVisibility())
      .map((el) => ({ selector: window.__accessfix.describe(el), html: el.outerHTML.slice(0, 400) }));
  });
  await page.evaluate(() => delete window.__accessfix);

  const found = [];
  if (trapped.length) found.push({ id: 'keyboard-trap', severity: 'critical', title: 'Tab key gets stuck', wcag: ['2.1.2'], places: trapped });
  if (mouseOnly.length) found.push({ id: 'mouse-only', severity: 'critical', title: 'Control works only with a mouse', wcag: ['2.1.1'], places: mouseOnly });
  if (noFocus.length) found.push({ id: 'focus-not-visible', severity: 'serious', title: 'No visible focus', wcag: ['2.4.7'], places: noFocus });
  return found;
}

export async function checkReflow(page) {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForTimeout(200);
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    const extra = root.scrollWidth - root.clientWidth;
    // overflow-x:hidden or clip means there is no sideways scroll to report.
    const hidden = [root, document.body].some((el) => /hidden|clip/.test(getComputedStyle(el).overflowX));
    return hidden ? 0 : extra;
  });
  if (overflow <= 4) return [];
  return [{
    id: 'reflow', severity: 'moderate', title: 'Sideways scrolling on small screens', wcag: ['1.4.10'],
    places: [{ selector: 'page', html: '', detail: `At 320px wide the page is ${overflow}px too wide.` }],
  }];
}

// Opens closed menus and panels one at a time, because their contents cannot be checked while hidden.
// Only buttons that announce themselves as open/close switches are pressed, never submit buttons.
export async function withMenusOpen(page, inspect, limit = 4) {
  const names = await page.evaluate((max) => {
    const toggles = [...document.querySelectorAll('button[aria-expanded="false"],[role="button"][aria-expanded="false"]')]
      .filter((el) => el.checkVisibility() && !el.disabled && !(el.form && el.type === 'submit')).slice(0, max);
    toggles.forEach((el, i) => el.setAttribute('data-accessfix-toggle', i));
    return toggles.map((el) => (el.getAttribute('aria-label') || el.innerText || 'menu').trim().replace(/\s+/g, ' ').slice(0, 40));
  }, limit);
  const address = page.url();
  for (const [i, name] of names.entries()) {
    const toggle = page.locator(`[data-accessfix-toggle="${i}"]`);
    try {
      await toggle.click({ timeout: 1500 });
      await page.waitForTimeout(400);
      if (page.url() !== address) return;
      if ((await toggle.getAttribute('aria-expanded', { timeout: 500 })) === 'true') await inspect(name);
      await page.keyboard.press('Escape');
      if ((await toggle.getAttribute('aria-expanded', { timeout: 500 })) === 'true') await toggle.click({ timeout: 1500 });
      await page.waitForTimeout(200);
    } catch {
      // Covered by something else or gone: leave it.
    }
  }
}
