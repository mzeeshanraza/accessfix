// Things a program can suspect but a person has to judge. They are listed apart from the problems.
export async function checkContent(page) {
  return page.evaluate(() => {
    const visible = (el) => el.checkVisibility() && el.getClientRects().length > 0;
    const place = (el, detail) => ({ selector: window.__accessfixPath(el), html: el.outerHTML.slice(0, 400), detail });
    const nameOf = (el) => (el.getAttribute('aria-label') ?? el.innerText ?? '').trim().toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').trim();

    const badAlt = [...document.querySelectorAll('img[alt]')].filter((el) => {
      const alt = el.alt.trim();
      return alt && visible(el) && (/\.(jpe?g|png|gif|webp|svg|avif)$/i.test(alt) || /^(image|photo|picture|img|graphic|logo|untitled|product)[\s_-]*\d*$/i.test(alt) || /^(img|dsc|screenshot)[_\s-]?\d+/i.test(alt));
    }).map((el) => place(el, `The description is "${el.alt.slice(0, 80)}".`));

    const VAGUE = new Set(['click here', 'here', 'read more', 'learn more', 'more', 'link', 'this', 'details', 'view', 'view more', 'see more']);
    const vague = [...document.querySelectorAll('a[href]')]
      .filter((el) => VAGUE.has(nameOf(el)) && !el.hasAttribute('aria-labelledby') && visible(el))
      .map((el) => place(el, `The link says only "${nameOf(el)}".`));

    const placeholder = [...document.querySelectorAll('input[placeholder],textarea[placeholder]')]
      .filter((el) => visible(el) && !el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.title)
      .map((el) => place(el, `The hint "${el.placeholder.slice(0, 80)}" disappears once the customer types.`));

    const autoplay = [...document.querySelectorAll('video[autoplay]:not([controls]),audio[autoplay]:not([controls])')]
      .filter((el) => el.tagName === 'AUDIO' || visible(el)).map((el) => place(el));

    return [
      { id: 'alt-quality', places: badAlt },
      { id: 'vague-link', places: vague },
      { id: 'placeholder-label', places: placeholder },
      { id: 'autoplay', places: autoplay },
    ].filter((item) => item.places.length);
  });
}

// WCAG 1.4.12: text must still fit when a reader adds more space between lines and letters.
export async function checkTextSpacing(page) {
  const places = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('body *')].filter((el) => {
      if (!el.checkVisibility() || ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return false;
      const style = getComputedStyle(el);
      return /hidden|clip/.test(style.overflowY + style.overflowX) && el.clientHeight > 8 && el.clientWidth > 8
        && el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    });
    const sheet = document.createElement('style');
    sheet.textContent = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}';
    document.head.append(sheet);
    const cut = boxes.filter((el) => el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4)
      .map((el) => ({ selector: window.__accessfixPath(el), html: el.outerHTML.slice(0, 400) }));
    sheet.remove();
    return cut;
  });
  return places.length ? [{ id: 'text-spacing', places }] : [];
}
