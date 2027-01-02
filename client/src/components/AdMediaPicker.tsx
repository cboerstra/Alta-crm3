import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { FolderOpen, Upload, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { MediaLibraryPicker } from "@/components/MediaLibraryPicker";
import { toast } from "sonner";

type Media = { squareImageUrl: string; imageUrl: string; storyImageUrl: string; videoUrl: string; thumbnailUrl: string };
type Field = keyof Media;

type Props = Media & {
  /** Gets only what changed, so an upload finishing late doesn't undo other edits. */
  onChange: (changed: Partial<Media>) => void;
  /** The campaign being edited: the library opens on its folder, and uploads are filed there. */
  campaignId?: number | null;
};

const MAX_VIDEO_MB = 250;

/** POST a file with upload progress (fetch can't report it). Resolves with the stored /uploads/… address. */
function uploadWithProgress(endpoint: string, file: File, onProgress: (pct: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", endpoint);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      let body: any = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && body?.url) resolve(body.url);
      else if (xhr.status === 413) reject(new Error("That file is larger than the server accepts. Export a smaller version (under 100 MB is safest)."));
      else reject(new Error(body?.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

const SPOTS: { field: Field; title: string; size: string; where: string; shape: string; ratio: [min: number, max: number] }[] = [
  { field: "squareImageUrl", title: "Facebook square picture", size: "1080 × 1080", where: "Facebook feed, Marketplace and search", shape: "aspect-square", ratio: [0.95, 1.05] },
  { field: "imageUrl", title: "Feed picture", size: "1080 × 1350", where: "Instagram feed, and Facebook if there's no square one", shape: "aspect-[4/5]", ratio: [0.75, 2] },
  { field: "storyImageUrl", title: "Instagram / Stories picture", size: "1080 × 1920", where: "Full screen in Stories and Reels", shape: "aspect-[9/16]", ratio: [0, 0.7] },
  { field: "videoUrl", title: "Reel", size: "1080 × 1920 MP4 or MOV", where: "Facebook and Instagram Reels, Stories and feeds", shape: "aspect-[9/16]", ratio: [0, 0.7] },
];

/** The campaign's pictures for each place, and its Reel, each in its own spot. */
export function AdMediaPicker({ onChange, campaignId, ...media }: Props) {
  const fileInputs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
  const [progress, setProgress] = useState<Partial<Record<Field, number>>>({});
  const [shapes, setShapes] = useState<Partial<Record<Field, { url: string; text: string; warn: boolean }>>>({});
  const [library, setLibrary] = useState<Field | null>(null);
  const { data: folderData } = trpc.media.folders.useQuery(undefined, { staleTime: 60_000 });
  const campaignFolderId = campaignId
    ? folderData?.folders.find((f) => f.kind === "campaign" && f.adCampaignId === campaignId)?.id ?? null
    : null;
  const saveToLibrary = trpc.media.upload.useMutation();
  const utils = trpc.useUtils();

  const upload = async (file: File, field: Field) => {
    const video = field === "videoUrl";
    if (video && file.size > MAX_VIDEO_MB * 1024 * 1024) {
      toast.error(`The video is over ${MAX_VIDEO_MB} MB. Export it smaller (1080×1920, under 100 MB is plenty).`);
      return;
    }
    const showProgress = (pct: number | undefined) => setProgress((p) => ({ ...p, [field]: pct }));
    showProgress(0);
    try {
      const url = await uploadWithProgress(video ? "/api/upload-video" : "/api/upload", file, showProgress);
      onChange({ [field]: url });
      // File it in the Media Library too (the campaign's folder when there is one), so it can be reused.
      saveToLibrary.mutate({
        fileUrl: url,
        fileKey: url.replace(/^\/uploads\//, ""),
        fileName: file.name,
        contentType: file.type || (video ? "video/mp4" : "image/jpeg"),
        fileSize: file.size,
        fileType: video ? "video" : "image",
        label: file.name.replace(/\.[^.]+$/, ""),
        folderId: campaignFolderId,
      }, { onSuccess: () => { utils.media.list.invalidate(); utils.media.folders.invalidate(); } });
      toast.success(video ? "Reel uploaded" : "Picture uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      showProgress(undefined);
    }
  };

  const buttons = (field: Field, name: string) => (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={progress[field] !== undefined}
        onClick={() => fileInputs.current[field]?.click()} aria-label={`Upload the ${name}`}>
        <Upload className="h-4 w-4" /> Upload
      </Button>
      <Button type="button" variant="outline" size="sm" disabled={progress[field] !== undefined}
        onClick={() => setLibrary(field)} aria-label={`Choose the ${name} from the Media Library`}>
        <FolderOpen className="h-4 w-4" /> Library
      </Button>
      <input ref={(el) => { fileInputs.current[field] = el; }} type="file" className="hidden"
        accept={field === "videoUrl" ? "video/mp4,video/quicktime,.mp4,.mov,.m4v" : "image/jpeg,image/png,image/webp"}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f, field); }} />
    </div>
  );

  const noteShape = (spot: (typeof SPOTS)[number], width: number, height: number, seconds?: number) => {
    const ratio = width / height;
    const warn = ratio < spot.ratio[0] || ratio > spot.ratio[1];
    const text = `${width} × ${height}${seconds ? `, ${Math.round(seconds)} s` : ""}` +
      (warn ? `. Wrong shape for this spot; use ${spot.size.replace(" MP4 or MOV", "")}.` : "");
    setShapes((s) => ({ ...s, [spot.field]: { url: media[spot.field], text, warn } }));
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SPOTS.map((spot) => {
          const url = media[spot.field];
          const shape = shapes[spot.field]?.url === url ? shapes[spot.field] : undefined;
          const pct = progress[spot.field];
          const preview = `mx-auto h-48 max-w-full rounded-md border object-contain ${spot.shape}`;
          return (
            <section key={spot.field} aria-label={spot.title} className="flex flex-col gap-2 rounded-lg border p-3">
              <div>
                <h4 className="text-sm font-medium">{spot.title}</h4>
                <p className="text-xs text-muted-foreground">{spot.size}</p>
                <p className="text-xs text-muted-foreground">{spot.where}</p>
              </div>
              {url ? (
                <div className="space-y-1">
                  {spot.field === "videoUrl" ? (
                    <video key={url} src={url} poster={media.thumbnailUrl || undefined} controls playsInline className={`${preview} bg-black`}
                      onLoadedMetadata={(e) => noteShape(spot, e.currentTarget.videoWidth, e.currentTarget.videoHeight, e.currentTarget.duration)} />
                  ) : (
                    <img src={url} alt={`${spot.title} preview`} className={preview}
                      onLoad={(e) => noteShape(spot, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />
                  )}
                  {shape && <p className={`text-xs ${shape.warn ? "text-amber-700" : "text-muted-foreground"}`}>{shape.text}</p>}
                </div>
              ) : (
                <div className={`mx-auto flex h-48 max-w-full items-center justify-center rounded-md border-2 border-dashed p-2 text-center text-xs text-muted-foreground ${spot.shape}`}>
                  Nothing here yet
                </div>
              )}
              {pct !== undefined && (
                <div className="space-y-1">
                  <Progress value={pct} />
                  <p className="text-xs text-muted-foreground">Uploading… {pct}%</p>
                </div>
              )}
              <div className="mt-auto space-y-2">
                {buttons(spot.field, spot.title)}
                {url ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ [spot.field]: "" })} aria-label={`Remove the ${spot.title}`}>
                    <X className="h-4 w-4" /> Remove
                  </Button>
                ) : spot.field !== "videoUrl" && (
                  <Input className="h-8 text-xs" aria-label={`${spot.title} address`} placeholder="or paste a picture address"
                    onBlur={(e) => { if (e.target.value.trim()) onChange({ [spot.field]: e.target.value.trim() }); }} />
                )}
              </div>
            </section>
          );
        })}
      </div>

      {media.videoUrl && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <p className="text-sm">Reel cover picture <span className="text-muted-foreground">(optional; Meta picks a frame if left blank)</span></p>
          {media.thumbnailUrl && (
            <>
              <img src={media.thumbnailUrl} alt="Reel cover preview" className="h-12 rounded border" />
              <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ thumbnailUrl: "" })}><X className="h-4 w-4" /> Remove</Button>
            </>
          )}
          {buttons("thumbnailUrl", "Reel cover")}
          {progress.thumbnailUrl !== undefined && <p className="text-xs text-muted-foreground">Uploading… {progress.thumbnailUrl}%</p>}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Use any or all of these. With pictures and a Reel, Meta runs the Reel as a second ad on the same budget.
      </p>

      <MediaLibraryPicker
        open={library !== null}
        onClose={() => setLibrary(null)}
        kind={library === "videoUrl" ? "video" : "image"}
        campaignId={campaignId}
        onPick={(url) => library && onChange({ [library]: url })}
      />
    </div>
  );
}
