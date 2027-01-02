// Reads a campaign text file: one "Label: value" per line under section
// headings. The ad and its landing page are filled from the same file, so their
// wording can't drift apart.

import { areaByName, MIN_HOUSING_RADIUS_MILES, UTAH_AREAS, type TargetArea } from "./metaGeo";
import { AD_PLATFORMS } from "./metaPlacements";

export const CTA_OPTIONS = ["LEARN_MORE", "SIGN_UP", "GET_QUOTE", "APPLY_NOW", "CONTACT_US", "GET_OFFER", "SUBSCRIBE"];

/** Campaign form fields a file can fill. A blank line in the file leaves its field out. */
export type ScriptAd = Partial<Record<
  "name" | "headline" | "primaryText" | "adDescription" | "callToAction" | "dailyBudget" | "endDate" |
  "imageUrl" | "squareImageUrl" | "storyImageUrl" | "videoUrl", string
>> & { areas?: TargetArea[]; platforms?: string[] };

export const PAGE_LINES = {
  eyebrow: "Eyebrow",
  headline: "Headline (H1)",
  heroSubhead: "Hero subhead",
  sectionSubhead: "Section subhead",
  lockedCount: "Locked count",
  formHeading: "Form heading",
  formText: "Form text",
  formButton: "Form button",
  finePrint: "Form fine print",
  freshness: "Freshness line",
} as const;
export type PageLine = keyof typeof PAGE_LINES;
export type PageCopy = Partial<Record<PageLine | "priceWording", string>>;

export type CampaignScript = {
  ad: ScriptAd;
  page: PageCopy;
  pageId?: number;
  pageSlug?: string;
  /** Reasons the file can't be used. */
  errors: string[];
  /** Things to check: what was changed, or couldn't be used. */
  notes: string[];
};

/** A text file's contents, whichever encoding Notepad saved it in. */
export function decodeTextFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// "under $400K", "$400,000 or less". A bare amount, or "up to $15,000", isn't the homes' price.
const PRICE_PHRASE = /(\b(?:under|below)\s+)?\$\s?\d+(?:,\d{3})*(?:\.\d+)?(?:\s?[KM]\b)?(\s+(?:or|and)\s+(?:less|under|below)\b)?/gi;

/** Puts the one price wording in place of every other way of saying the price, in capitals where the text is. */
export function usePriceWording(text: string, wording: string | undefined): string {
  if (!wording) return text;
  return text.replace(PRICE_PHRASE, (match, before?: string, after?: string) => {
    if (!before && !after) return match;
    // Already the wording, in a title's capitals.
    if (match.toLowerCase() === wording.toLowerCase() && match.replace(/[^\dKM]/g, "") === wording.replace(/[^\dKM]/g, "")) return match;
    const words = `${before ?? ""}${after ?? ""}`;
    return words === words.toUpperCase() ? wording.toUpperCase() : wording;
  });
}

const RATE_CLAIM = /(?<!-)\brates?\b|\bAPR\b|\d\.\d+\s*%/i;

type Section = "shared" | "ad" | "page" | "creatives";
const SECTIONS: [RegExp, Section][] = [
  [/^SHARED\b/i, "shared"], [/^AD\b/i, "ad"], [/^LANDING PAGE\b/i, "page"], [/^CREATIVES?\b/i, "creatives"],
];
/** A label without its size or note in brackets: "Reel (1080x1920 MP4)" is "reel". */
const plain = (label: string) => label.replace(/\(.*?\)/g, "").trim().toLowerCase();
const PAGE_LABELS = new Map(Object.entries(PAGE_LINES).map(([line, label]) => [plain(label), line as PageLine]));
const LABELS: Record<Section, string[]> = {
  shared: ["price wording", "tagline"],
  ad: ["campaign name", "headline", "primary text", "description", "cta", "daily budget", "campaign ends", "location", "placements"],
  page: ["destination page", "destination url", ...Array.from(PAGE_LABELS.keys())],
  creatives: ["portrait image", "instagram image", "reel", "square image"],
};

type Entry = { section: Section; label: string; value: string };

function readEntries(text: string): { entries: Entry[]; unknown: string[] } {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const entries: Entry[] = [];
  const unknown: string[] = [];
  let section: Section | undefined;
  let current: Entry | undefined;
  let inNote = false;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (inNote || line.startsWith("[")) { inNote = !line.endsWith("]"); return; }
    if (/^-{5,}$/.test(lines[i + 1]?.trim() ?? "")) {
      section = SECTIONS.find(([heading]) => heading.test(line))?.[1];
      current = undefined;
      return;
    }
    if (!section || /^-{5,}$/.test(line)) return;
    if (!line) { current = undefined; return; }
    const [, label, value] = line.match(/^([^:]{1,40}):\s*(.*)$/) ?? [];
    if (label && LABELS[section].includes(plain(label))) {
      current = { section, label: label.trim(), value: value.trim() };
      entries.push(current);
    } else if (label && /^[A-Z][\w/ -]*(\(.*\))?$/.test(label.trim()) && label.trim().split(/\s+/).length <= 4) {
      unknown.push(label.trim());
      current = undefined;
    } else if (current) {
      current.value = `${current.value} ${line}`.trim();
    }
  });
  return { entries, unknown };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "Jan 9, 2027", "1/9/2027" or "2027-01-09" as the form's yyyy-mm-dd. */
function toFormDate(value: string): string | null {
  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const named = value.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/i);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]].map(Number)
    : us ? [us[3], us[1], us[2]].map(Number)
    : named ? [Number(named[3]), MONTHS.indexOf(named[1].toLowerCase()) + 1, Number(named[2])]
    : [0, 0, 0];
  const date = new Date(Date.UTC(y, m - 1, d));
  return y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function parseCampaignScript(text: string): CampaignScript {
  const { entries, unknown } = readEntries(text);
  const script: CampaignScript = { ad: {}, page: {}, errors: [], notes: [] };
  const { ad, page, errors, notes } = script;
  if (!entries.some((e) => e.value)) {
    errors.push("This doesn't look like a campaign text file. It needs the section headings (SHARED, AD, LANDING PAGE, CREATIVES) with a line of dashes under each.");
    return script;
  }
  for (const label of unknown) notes.push(`"${label}" isn't a label this form knows, so it was skipped. Check its spelling.`);

  const shared = (label: string) => entries.find((e) => e.section === "shared" && plain(e.label) === label)?.value || undefined;
  const price = shared("price wording");
  const repriced: string[] = [];
  /** Wording people will read: checked for rates, and given the one price wording. */
  const copy = (e: Entry) => {
    if (RATE_CLAIM.test(e.value)) errors.push(`"${e.label}" mentions a rate: "${e.value}". Take it out and upload the file again.`);
    const text = usePriceWording(e.value, price);
    if (text !== e.value) repriced.push(e.label);
    return text;
  };

  const adFields: Record<string, (e: Entry) => void> = {
    "campaign name": (e) => { ad.name = e.value; },
    headline: (e) => { ad.headline = copy(e); },
    "primary text": (e) => { ad.primaryText = copy(e); },
    description: (e) => { ad.adDescription = copy(e); },
    cta: ({ value }) => {
      const option = value.trim().toUpperCase().replace(/\s+/g, "_");
      if (CTA_OPTIONS.includes(option)) ad.callToAction = option;
      else notes.push(`CTA "${value}" isn't a button Meta offers here. Choose one on the Ad creative tab.`);
    },
    "daily budget": ({ value }) => {
      const amount = Number(value.match(/\d[\d,]*(?:\.\d+)?/)?.[0].replace(/,/g, ""));
      if (amount > 0) ad.dailyBudget = String(amount);
      else notes.push(`Daily budget "${value}" has no amount in it.`);
    },
    "campaign ends": ({ value }) => {
      const date = toFormDate(value);
      if (date) ad.endDate = date;
      else notes.push(`Campaign ends "${value}" isn't a date. Write it like Jan 9, 2027.`);
    },
    location: ({ value }) => {
      const miles = Number(value.match(/(\d+)[\s-]*mi/i)?.[1] ?? MIN_HOUSING_RADIUS_MILES);
      if (miles < MIN_HOUSING_RADIUS_MILES) notes.push(`Location: ${miles} miles is too narrow for a housing ad, so ${MIN_HOUSING_RADIUS_MILES} is used.`);
      const names = value.replace(/,?\s*\d+[\s-]*mi.*$/i, "").split(/\s*(?:[+,&]|\band\b)\s*/i).filter(Boolean);
      const areas: TargetArea[] = [];
      for (const name of names) {
        const known = UTAH_AREAS.find((a) => a.name.toLowerCase() === name.toLowerCase());
        if (known) areas.push(areaByName(known.name, miles)!);
        else notes.push(`Location "${name}" isn't on the list of towns. Add it on the Basics tab.`);
      }
      if (areas.length) ad.areas = areas;
    },
    placements: ({ value }) => {
      const platforms = AD_PLATFORMS.filter((p) => value.toLowerCase().includes(p.label.toLowerCase())).map((p) => p.id);
      if (platforms.length) ad.platforms = platforms;
      else notes.push(`Placements "${value}" names no platform, such as Facebook or Instagram.`);
      if (/\bfeeds?\b/i.test(value) && !/stor|reel/i.test(value)) {
        notes.push("Placements: a campaign can't be kept to the Feed only. Meta also shows it in Stories and Reels.");
      }
    },
  };
  const files: Record<string, "imageUrl" | "storyImageUrl" | "videoUrl" | "squareImageUrl"> = {
    "portrait image": "imageUrl", "instagram image": "storyImageUrl", reel: "videoUrl", "square image": "squareImageUrl",
  };

  for (const e of entries) {
    if (!e.value) continue;
    const label = plain(e.label);
    if (e.section === "ad") adFields[label](e);
    else if (e.section === "creatives") {
      if (/^(\/uploads\/|https:\/\/)\S+$/.test(e.value)) ad[files[label]] = e.value;
      else notes.push(`${e.label}: "${e.value}" isn't a file address. Upload the file on the Ad creative tab.`);
    } else if (label === "destination page") {
      script.pageId = Number(e.value.match(/\d+/)?.[0]) || undefined;
    } else if (label === "destination url") {
      script.pageSlug = e.value.replace(/[?#].*$/, "").replace(/\/+$/, "").split("/").pop() || undefined;
    } else if (e.section === "page") {
      page[PAGE_LABELS.get(label)!] = copy(e);
    }
  }
  if (price) page.priceWording = price;
  if (repriced.length) notes.push(`Price wording "${price}" was put in these lines, which said it another way: ${repriced.join(", ")}.`);
  const tagline = shared("tagline");
  if (tagline) {
    const without = [["the ad's primary text", ad.primaryText], ["the page's hero subhead", page.heroSubhead]]
      .filter(([, text]) => text && !letters(text).includes(letters(tagline))).map(([where]) => where);
    if (without.length) notes.push(`The tagline "${tagline}" isn't in ${without.join(" or ")}.`);
  }
  return script;
}
