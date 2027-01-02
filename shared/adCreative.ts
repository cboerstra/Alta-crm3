/** What a campaign's ads are made of, as stored in ad_campaigns.creative. */
export type AdCreative = {
  primaryText?: string;
  headline?: string;
  description?: string;
  /** Feed picture, 4:5 (1080×1350). */
  imageUrl?: string;
  imageHash?: string;
  /** Facebook feed picture, 1:1 (1080×1080). The feed picture is used there when absent. */
  squareImageUrl?: string;
  /** Full-screen picture for Stories, 9:16 (1080×1920). */
  storyImageUrl?: string;
  /** The Reel, a vertical MP4 or MOV. */
  videoUrl?: string;
  videoId?: string;
  /** Cover image for the Reel. */
  thumbnailUrl?: string;
  callToAction?: string;
  /** The Reel's own ad on Meta, when the campaign also has a picture ad (the one in metaAdId). */
  reelCreativeId?: string;
  reelAdId?: string;
};

export type AdCreativeForm = {
  primaryText: string;
  headline: string;
  adDescription: string;
  imageUrl: string;
  squareImageUrl: string;
  storyImageUrl: string;
  videoUrl: string;
  thumbnailUrl: string;
  callToAction: string;
};

/**
 * The creative to save from the campaign form. Keeps what's already uploaded to
 * Meta (image hash, video id) unless that image or video was changed.
 */
export function editedCreative(existing: AdCreative | null | undefined, form: AdCreativeForm): AdCreative | null {
  const fields = {
    primaryText: form.primaryText || undefined,
    headline: form.headline || undefined,
    description: form.adDescription || undefined,
    imageUrl: form.imageUrl || undefined,
    squareImageUrl: form.squareImageUrl || undefined,
    storyImageUrl: form.storyImageUrl || undefined,
    videoUrl: form.videoUrl || undefined,
    thumbnailUrl: form.thumbnailUrl || undefined,
  };
  const imageHash = (existing?.imageUrl ?? "") === form.imageUrl ? existing?.imageHash : undefined;
  const videoId = (existing?.videoUrl ?? "") === form.videoUrl ? existing?.videoId : undefined;
  if (!Object.values(fields).some(Boolean) && !imageHash && !videoId) return null;
  return { ...fields, imageHash, videoId, callToAction: form.callToAction };
}
