import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { streetViewUrl } from "@shared/propertyPage";

type Props = {
  home: { address: string; photoUrl: string | null; useStreetView: boolean };
  streetViewKey: string | null;
};

/** The uploaded photo, else Google Street View, else a plain panel when Google has no picture there. */
export default function HomePicture({ home, streetViewKey }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const streetView = !home.photoUrl && home.useStreetView && streetViewKey ? streetViewUrl(home.address, streetViewKey) : null;
  const src = home.photoUrl ?? streetView;
  useEffect(() => setFailed(null), [src]);

  // 640×400 matches the size asked of Google, so its logo is never cropped off.
  if (!src || failed === src) {
    return (
      <div className="flex aspect-[640/400] w-full flex-col items-center justify-center gap-2 bg-muted px-6 text-center text-sm text-muted-foreground">
        <MapPin className="h-7 w-7" aria-hidden />
        {home.address}
      </div>
    );
  }
  return (
    <figure className="m-0">
      <img
        src={src}
        alt={streetView ? `Street view near ${home.address}` : home.address}
        loading="lazy"
        className="block aspect-[640/400] w-full object-cover"
        onError={() => setFailed(src)}
      />
      {streetView && (
        <figcaption className="px-4 pt-2 text-right text-xs text-muted-foreground">
          Street View from <span translate="no" className="whitespace-nowrap">Google Maps</span>
        </figcaption>
      )}
    </figure>
  );
}
