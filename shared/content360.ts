import type { AdCreative } from "./adCreative";

/** What a campaign can post to social accounts through Content 360. Each is a separate post. */
export const CONTENT360_FORMATS = ["post", "story", "reel"] as const;
export type Content360Format = (typeof CONTENT360_FORMATS)[number];

/** What a post was made from: its format, or the square picture when a feed post used that one. */
export type Content360Kind = Content360Format | "square";

export const CONTENT360_LABELS: Record<Content360Kind, string> = {
  post: "feed picture",
  square: "square picture",
  story: "Stories picture",
  reel: "Reel",
};

/** The campaign file a format posts. Facebook gets the square picture; each feed picture stands in for the other. */
export function content360Media(creative: AdCreative, format: Content360Format, provider?: string): { kind: Content360Kind; url: string } | null {
  const pick = (kind: Content360Kind, url?: string) => (url ? { kind, url } : null);
  if (format === "story") return pick("story", creative.storyImageUrl);
  if (format === "reel") return pick("reel", creative.videoUrl);
  const feed = pick("post", creative.imageUrl);
  const square = pick("square", creative.squareImageUrl);
  return provider === "facebook_page" ? square ?? feed : feed ?? square;
}

const STORY_PROVIDERS = ["facebook_page", "instagram", "instagram_standalone"];

/** Whether an account on this network can show the format. */
export function accountTakes(provider: string, format: Content360Format): boolean {
  if (format === "story") return STORY_PROVIDERS.includes(provider);
  if (format === "post") return provider !== "youtube";
  return true;
}
