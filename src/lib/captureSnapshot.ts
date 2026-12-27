import type { Options } from 'html2canvas';

const UNSUPPORTED_COLOR_FN_RE = /(?:^|[^a-zA-Z0-9_-])(oklch|oklab|lch|lab|color-mix|color|light-dark)\(/i;
const HAS_UNSUPPORTED_COLOR_RE = /\b(oklch|oklab|lch|lab|color-mix|color|light-dark)\(/i;

const COLOR_PROPS: Array<{ js: string; css: string }> = [
  { js: 'color', css: 'color' },
  { js: 'backgroundColor', css: 'background-color' },
  { js: 'borderTopColor', css: 'border-top-color' },
  { js: 'borderRightColor', css: 'border-right-color' },
  { js: 'borderBottomColor', css: 'border-bottom-color' },
  { js: 'borderLeftColor', css: 'border-left-color' },
  { js: 'outlineColor', css: 'outline-color' },
  { js: 'textDecorationColor', css: 'text-decoration-color' },
  { js: 'columnRuleColor', css: 'column-rule-color' },
  { js: 'caretColor', css: 'caret-color' },
  { js: 'boxShadow', css: 'box-shadow' },
  { js: 'textShadow', css: 'text-shadow' },
  { js: 'backgroundImage', css: 'background-image' },
  { js: 'fill', css: 'fill' },
  { js: 'stroke', css: 'stroke' },
  { js: 'stopColor', css: 'stop-color' },
];

function createColorResolver(): (expr: string) => string {
  const cache = new Map<string, string>();
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const samplePixel = (val: string, sentinel: string): [number, number, number, number] | null => {
    if (!ctx) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = sentinel;
    ctx.fillRect(0, 0, 1, 1);
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = val;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3]];
  };

  return (expr: string): string => {
    const trimmed = expr.trim();
    const cached = cache.get(trimmed);
    if (cached !== undefined) return cached;

    // Unresolved CSS custom property expressions cannot be evaluated by Canvas 2D directly.
    // Computed styles from live DOM nodes will already have exact resolved values applied inline.
    if (/var\(/i.test(trimmed) || !ctx) {
      cache.set(trimmed, 'rgba(0, 0, 0, 0)');
      return 'rgba(0, 0, 0, 0)';
    }

    try {
      const p1 = samplePixel(trimmed, '#fe01fc');
      const p2 = samplePixel(trimmed, '#01fe03');
      if (p1 && p2 && p1[0] === p2[0] && p1[1] === p2[1] && p1[2] === p2[2] && p1[3] === p2[3]) {
        const a = Math.round((p1[3] / 255) * 1000) / 1000;
        const rgba = `rgba(${p1[0]}, ${p1[1]}, ${p1[2]}, ${a})`;
        cache.set(trimmed, rgba);
        return rgba;
      }
    } catch {
      // Fallback below
    }

    cache.set(trimmed, 'rgba(0, 0, 0, 0)');
    return 'rgba(0, 0, 0, 0)';
  };
}

/**
 * Balanced-parenthesis scanner that replaces every unsupported modern CSS color function
 * (oklch, oklab, lch, lab, color-mix, color, light-dark) with sRGB rgba(...) so html2canvas 1.4
 * never crashes when parsing Tailwind v4 stylesheets or computed styles.
 */
function replaceUnsupportedColorFns(cssText: string, resolveColor: (expr: string) => string): string {
  if (!cssText || !HAS_UNSUPPORTED_COLOR_RE.test(cssText)) return cssText;

  let out = '';
  let i = 0;
  const len = cssText.length;

  while (i < len) {
    const ch = cssText[i];
    // Quick check before running regex
    if (
      ch === 'o' || ch === 'O' ||
      ch === 'l' || ch === 'L' ||
      ch === 'c' || ch === 'C'
    ) {
      const prev = i > 0 ? cssText[i - 1] : '';
      const isBoundary = !prev || !/[a-zA-Z0-9_-]/.test(prev);
      if (isBoundary) {
        const slice = cssText.slice(i, i + 12);
        const match = slice.match(/^(oklch|oklab|lch|lab|color-mix|color|light-dark)\(/i);
        if (match) {
          const start = i;
          let depth = 0;
          let j = i + match[0].length - 1;
          while (j < len) {
            if (cssText[j] === '(') depth++;
            else if (cssText[j] === ')') {
              depth--;
              if (depth === 0) {
                j++;
                break;
              }
            }
            j++;
          }
          const fullExpr = cssText.slice(start, j);
          out += resolveColor(fullExpr);
          i = j;
          continue;
        }
      }
    }

    out += ch;
    i++;
  }

  return out;
}

function collectLiveColorOverrides(root: HTMLElement, resolveColor: (expr: string) => string) {
  const liveNodes: Element[] = [root, ...Array.from(root.querySelectorAll('*'))];
  const overrides: Array<Array<[string, string]>> = [];

  for (const node of liveNodes) {
    const cs = window.getComputedStyle(node);
    const props: Array<[string, string]> = [];
    for (const { css } of COLOR_PROPS) {
      const val = cs.getPropertyValue(css);
      if (!val || val === 'none' || val === 'normal' || val === 'auto') continue;
      if (css === 'outline-color' && cs.getPropertyValue('outline-width') === '0px') continue;
      if (css === 'border-top-color' && cs.getPropertyValue('border-top-width') === '0px') continue;
      if (css === 'border-right-color' && cs.getPropertyValue('border-right-width') === '0px') continue;
      if (css === 'border-bottom-color' && cs.getPropertyValue('border-bottom-width') === '0px') continue;
      if (css === 'border-left-color' && cs.getPropertyValue('border-left-width') === '0px') continue;
      if (css === 'column-rule-color' && cs.getPropertyValue('column-rule-width') === '0px') continue;
      if (css === 'caret-color') continue;

      const safeVal = UNSUPPORTED_COLOR_FN_RE.test(val)
        ? replaceUnsupportedColorFns(val, resolveColor)
        : val;
      props.push([css, safeVal]);
    }
    overrides.push(props);
  }
  return { count: liveNodes.length, overrides };
}

function readAccessibleStylesheetText(sheet: CSSStyleSheet): string | null {
  try {
    const rules = sheet.cssRules;
    if (!rules) return null;
    const parts: string[] = [];
    for (let i = 0; i < rules.length; i++) {
      parts.push(rules[i].cssText);
    }
    return parts.join('\n');
  } catch {
    return null;
  }
}

export async function captureElementToCanvas(
  element: HTMLElement,
  options: Partial<Options> = {}
): Promise<HTMLCanvasElement> {
  const resolveColor = createColorResolver();
  const { count: liveCount, overrides } = collectLiveColorOverrides(element, resolveColor);

  // Snapshot live stylesheet texts (including Vite-bundled <link rel="stylesheet"> in production)
  const sheetByHref = new Map<string, string>();
  for (let i = 0; i < document.styleSheets.length; i++) {
    const sheet = document.styleSheets[i];
    if (!sheet.href) continue;
    const cssText = readAccessibleStylesheetText(sheet);
    if (cssText !== null) {
      sheetByHref.set(sheet.href, cssText);
    }
  }

  const { default: html2canvas } = await import('html2canvas');
  const userOnClone = options.onclone;

  return html2canvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
    logging: false,
    ...options,
    onclone: (clonedDoc: Document, clonedEl: HTMLElement) => {
      // 1. Sanitize all inline <style> tags inside the cloned document
      const styleTags = Array.from(clonedDoc.querySelectorAll('style'));
      for (const tag of styleTags) {
        if (tag.textContent && HAS_UNSUPPORTED_COLOR_RE.test(tag.textContent)) {
          tag.textContent = replaceUnsupportedColorFns(tag.textContent, resolveColor);
        }
      }

      // 2. Replace same-origin <link rel="stylesheet"> tags with sanitized inline <style> tags
      const linkTags = Array.from(clonedDoc.querySelectorAll('link[rel="stylesheet"]'));
      for (const link of linkTags) {
        const href = (link as HTMLLinkElement).href || link.getAttribute('href') || '';
        let rawCss = sheetByHref.get(href);
        if (!rawCss && href) {
          for (const [key, val] of sheetByHref.entries()) {
            if (key.endsWith(href) || href.endsWith(key)) {
              rawCss = val;
              break;
            }
          }
        }
        if (rawCss !== undefined && HAS_UNSUPPORTED_COLOR_RE.test(rawCss)) {
          const styleEl = clonedDoc.createElement('style');
          styleEl.textContent = replaceUnsupportedColorFns(rawCss, resolveColor);
          link.parentNode?.replaceChild(styleEl, link);
        }
      }

      // 3. Sanitize inline style attributes across cloned document root/body/ancestors
      const sanitizeInlineAttr = (el: Element | null) => {
        if (!el) return;
        const s = el.getAttribute('style');
        if (s && HAS_UNSUPPORTED_COLOR_RE.test(s)) {
          el.setAttribute('style', replaceUnsupportedColorFns(s, resolveColor));
        }
      };
      sanitizeInlineAttr(clonedDoc.documentElement);
      sanitizeInlineAttr(clonedDoc.body);

      // 4. Apply exact browser-resolved sRGB rgba(...) colors to every node in the capture subtree
      const clonedNodes: Element[] = [clonedEl, ...Array.from(clonedEl.querySelectorAll('*'))];
      for (const cn of clonedNodes) sanitizeInlineAttr(cn);

      if (clonedNodes.length === liveCount) {
        for (let i = 0; i < clonedNodes.length; i++) {
          const props = overrides[i];
          if (!props || props.length === 0) continue;
          const styleObj = (clonedNodes[i] as HTMLElement | SVGElement).style;
          if (!styleObj) continue;
          for (const [cssProp, rgbaVal] of props) {
            styleObj.setProperty(cssProp, rgbaVal, 'important');
          }
        }
      }

      if (userOnClone) {
        userOnClone(clonedDoc, clonedEl);
      }
    },
  });
}
