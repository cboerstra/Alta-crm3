/** What a campaign can post to social accounts through Content 360. Each is a separate post. */
export const CONTENT360_FORMATS = ["post", "story", "reel"] as const;
export type Content360Format = (typeof CONTENT360_FORMATS)[number];

export const CONTENT360_LABELS: Record<Content360Format, string> = {
  post: "feed picture",
  story: "Stories picture",
  reel: "Reel",
};

/** The campaign file each format posts. */
export const CONTENT360_MEDIA = { post: "imageUrl", story: "storyImageUrl", reel: "videoUrl" } as const;

const STORY_PROVIDERS = ["facebook_page", "instagram", "instagram_standalone"];

/** Whether an account on this network can show the format. */
export function accountTakes(provider: string, format: Content360Format): boolean {
  if (format === "story") return STORY_PROVIDERS.includes(provider);
  if (format === "post") return provider !== "youtube";
  return true;
}
