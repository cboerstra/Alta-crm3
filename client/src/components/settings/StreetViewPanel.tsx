import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, MapPin } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { streetViewUrl } from "@shared/propertyPage";

/**
 * A view that hasn't been asked for before. Google can keep answering a repeated
 * request from its cache even after it starts refusing the key.
 */
function testPictureUrl(key: string): string {
  const pick = (n: number) => Math.floor(Math.random() * n);
  return `${streetViewUrl("50 N Temple, Salt Lake City, UT", key)}&heading=${pick(360)}&pitch=${pick(21) - 10}&fov=${70 + pick(41)}`;
}

/** The Google key behind the Street View pictures on client property pages. */
export default function StreetViewPanel() {
  const utils = trpc.useUtils();
  const saved = trpc.propertyPages.getStreetViewKey.useQuery(undefined, { retry: false });
  const [key, setKey] = useState("");
  const [shown, setShown] = useState(false);
  const [test, setTest] = useState<"ok" | "failed" | null>(null);
  useEffect(() => { if (saved.data) setKey(saved.data); }, [saved.data]);

  // dataUpdatedAt: saving again, even the same key, checks again.
  const testUrl = useMemo(() => (saved.data ? testPictureUrl(saved.data) : null), [saved.data, saved.dataUpdatedAt]);
  useEffect(() => setTest(null), [testUrl]);

  const save = trpc.propertyPages.setStreetViewKey.useMutation({
    onSuccess: () => { toast.success("Street View key saved"); utils.propertyPages.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  if (saved.error) return null; // admins only
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><MapPin className="h-4 w-4" /> Google Street View</CardTitle>
        <CardDescription>Shows a street picture of each home on your clients' property pages.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>In Google Cloud, turn on billing and enable the <strong>Street View Static API</strong>.</li>
          <li>Under APIs &amp; Services → Credentials, create an API key.</li>
          <li>Restrict it to these websites: <code>https://freehomesearchutah.com/*</code>, <code>https://www.freehomesearchutah.com/*</code> and <code>https://altamortgagecrm.net/*</code>.</li>
          <li>Restrict it to the Street View Static API only. Visitors' browsers can see this key, so these limits are what protect it.</li>
        </ol>
        <div className="space-y-1.5">
          <Label htmlFor="street-view-key">API key</Label>
          <div className="flex gap-2">
            <Input id="street-view-key" type={shown ? "text" : "password"} autoComplete="new-password" spellCheck={false} value={key}
              onChange={(e) => { setKey(e.target.value); setTest(null); }} />
            <Button type="button" variant="outline" aria-controls="street-view-key" onClick={() => setShown(!shown)}>
              {shown ? <><EyeOff /> Hide</> : <><Eye /> Show</>}
            </Button>
          </div>
        </div>
        <Button disabled={save.isPending || key.trim() === (saved.data ?? "")} onClick={() => { setTest(null); save.mutate({ key }); }}>
          {save.isPending ? "Saving…" : "Save key"}
        </Button>
        {testUrl && (
          <div className="space-y-2">
            <p className="text-sm">
              {test === "ok" && "The key works. Test picture:"}
              {test === "failed" && <span className="text-destructive">Google didn't return a picture. Check billing, the API, and the website limits above. Changes at Google can take a few minutes.</span>}
              {!test && "Checking the key…"}
            </p>
            <img key={testUrl} src={testUrl} alt="Street View test"
              className={`w-64 rounded ${test === "ok" ? "" : "hidden"}`} onLoad={() => setTest("ok")} onError={() => setTest("failed")} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
