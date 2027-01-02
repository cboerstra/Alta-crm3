/**
 * Puts a campaign text file's wording on a landing page. Plain string work, so
 * everything in an uploaded HTML file except the words stays exactly as it was.
 */

import { PAGE_LINES, usePriceWording, type PageCopy, type PageLine } from "./campaignScript";

type PageFields = { headline?: string | null; subheadline?: string | null; bodyText?: string | null; ctaText?: string | null };
export type PageSource = { html: string | null; fields: PageFields };
export type PageCopyPlan = {
  /** The uploaded file with the new words, or null when the page has none. */
  html: string | null;
  /** Page settings to save; only those that differ. */
  fields: Partial<Record<keyof PageFields, string>>;
  changes: { label: string; from: string; to: string }[];
  /** Lines this page has no place for. */
  missing: string[];
};

type Span = { start: number; end: number };

/** The HTML with comments, scripts and styles blanked out, so searches skip them and positions still match. */
const visible = (html: string) =>
  html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, (m) => " ".repeat(m.length));

/** Where the contents of the element opened at `open` start and end. */
function contents(html: string, open: RegExpMatchArray): Span | null {
  const start = open.index! + open[0].length;
  const tags = new RegExp(`<(/?)${open[1]}\\b[^>]*>`, "gi");
  tags.lastIndex = start;
  for (let depth = 1, tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) return { start, end: tag.index };
  }
  return null;
}

const elements = (html: string, tag: string) => Array.from(html.matchAll(new RegExp(`<(${tag})\\b[^>]*>`, "gi")));
const byClass = (html: string, name: string) =>
  elements(html, "[a-z][a-z0-9]*").find((m) => m[0].match(/\sclass\s*=\s*["']([^"']*)["']/i)?.[1].split(/\s+/).includes(name));

/** The opening tag of the element holding a line. Pages can mark one with data-copy="eyebrow". */
function findLine(html: string, line: PageLine): RegExpMatchArray | undefined {
  const marked = elements(html, "[a-z][a-z0-9]*").find((m) => m[0].includes(`data-copy="${line}"`));
  if (marked) return marked;
  const form = html.match(/<form\b[^>]*\sdata-alta-form[^>]*>/i) ?? html.match(/<form\b[^>]*>/i);
  const before = (tag: string, after = 0) =>
    form && elements(html, tag).filter((m) => m.index! > after && m.index! < form.index!).pop();
  switch (line) {
    case "eyebrow": return byClass(html, "eyebrow");
    case "headline": return elements(html, "h1")[0];
    case "heroSubhead": return byClass(html, "hero-sub");
    case "sectionSubhead": return byClass(html, "section-sub");
    case "lockedCount": return byClass(html, "locked-count");
    case "formHeading": return before("h[23]") ?? undefined;
    case "formText": return before("p", before("h[23]")?.index) ?? undefined;
    case "formButton": return form ? elements(html, "button").find((m) => m.index! > form.index!) : undefined;
    case "finePrint": return byClass(html, "fine-print");
    case "freshness": return byClass(html, "freshness");
  }
}

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", middot: "·", bull: "•",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", hellip: "…",
};
const decode = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) =>
  hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITIES[name] ?? m);
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const BREAK = /\s*<br\s*\/?>\s*/gi;
/** An element's words; a line break reads as the dash the text file uses for it. */
const words = (inner: string) => decode(inner.replace(BREAK, " — ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
const STYLING = "span|strong|em|b|i|u";
const ONLY_WORDS = new RegExp(`^(?:[^<]|</?(?:${STYLING}|br)\\b[^>]*>)*$`, "i");

/** The new words as HTML, keeping line breaks and the styling of the same phrase (numbers may differ). */
function restyle(oldInner: string, text: string): string {
  let html = escape(text);
  const breaks = oldInner.match(BREAK)?.length ?? 0;
  for (let i = 0; i < breaks; i++) html = html.replace(" — ", "<br>");
  const styled = Array.from(oldInner.matchAll(new RegExp(`(<(${STYLING})\\b[^>]*>)([^<]+)</\\2>`, "gi")));
  const pieces: string[] = [];
  for (const [, open, tag, inner] of styled) {
    const phrase = inner.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\d[\d,]*/g, "\\d[\\d,]*");
    // Set aside as a marker, so a later phrase can't match inside this one's tag.
    html = html.replace(new RegExp(phrase, "i"), (m) => `\u0001${pieces.push(`${open}${m}</${tag}>`) - 1}\u0002`);
  }
  return html.replace(/\u0001(\d+)\u0002/g, (_, i) => pieces[Number(i)]);
}

const FIELD_FOR: Partial<Record<PageLine, keyof PageFields>> = {
  headline: "headline", heroSubhead: "subheadline", formText: "bodyText", formButton: "ctaText",
};

export function planPageCopy(page: PageSource, copy: PageCopy): PageCopyPlan {
  const plan: PageCopyPlan = { html: page.html, fields: {}, changes: [], missing: [] };

  for (const line of Object.keys(PAGE_LINES) as PageLine[]) {
    const text = copy[line]?.trim();
    if (!text) continue;
    const label = PAGE_LINES[line];
    let placed = false;
    let changed = false;

    if (plan.html !== null) {
      const html = plan.html;
      const seen = visible(html);
      const open = findLine(seen, line);
      const span = open && contents(seen, open);
      const inner = span && html.slice(span.start, span.end);
      if (span && inner && ONLY_WORDS.test(inner)) {
        placed = true;
        const from = words(inner);
        if (from !== text.replace(/\s+/g, " ")) {
          changed = true;
          plan.html = html.slice(0, span.start) + restyle(inner, text) + html.slice(span.end);
          plan.changes.push({ label, from, to: text });
        }
      } else if (words(seen).toLowerCase().includes(text.toLowerCase())) {
        placed = true;
      }
    }

    // A page's description is its own text when it has an uploaded file, not the form's.
    const field = line === "formText" && plan.html !== null ? undefined : FIELD_FOR[line];
    if (field) {
      const from = page.fields[field] ?? "";
      if (from !== text) {
        plan.fields[field] = text;
        if (!changed) plan.changes.push({ label: plan.html === null ? label : `${label}, in the page's settings`, from, to: text });
      }
      if (plan.html === null || line === "formButton") placed = true;
    }
    if (!placed) plan.missing.push(label);
  }

  if (plan.html !== null && copy.priceWording) {
    const html = plan.html;
    const seen = visible(html);
    let out = "";
    let end = 0;
    for (const m of Array.from(seen.matchAll(/>([^<]*\$[^<]*)</g))) {
      const start = m.index! + 1;
      const next = usePriceWording(m[1], escape(copy.priceWording));
      if (next === m[1]) continue;
      out += html.slice(end, start) + next;
      end = start + m[1].length;
      plan.changes.push({ label: "Price wording", from: words(m[1]), to: words(next) });
    }
    plan.html = out + html.slice(end);
  }
  return plan;
}
