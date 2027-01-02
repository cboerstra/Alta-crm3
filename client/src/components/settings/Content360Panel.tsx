import { useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const TOKEN_PAGE = "https://app.content360.io/os/profile/access-tokens";

/** Connects Content 360, so campaigns can post to the social accounts connected there. */
export default function Content360Panel() {
  const utils = trpc.useUtils();
  const settings = trpc.content360.settings.useQuery(undefined, { retry: false });
  const [workspace, setWorkspace] = useState("");
  const [accessToken, setAccessToken] = useState("");

  const connect = trpc.content360.connect.useMutation({
    onSuccess: ({ accounts }) => {
      toast.success(`Connected. ${accounts} social account${accounts === 1 ? "" : "s"} found in Content 360.`);
      setWorkspace("");
      setAccessToken("");
      utils.content360.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });
  const disconnect = trpc.content360.disconnect.useMutation({
    onSuccess: () => { toast.success("Content 360 disconnected"); utils.content360.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  if (settings.error) return <p className="text-sm text-muted-foreground">{settings.error.message}</p>;
  const connected = settings.data?.connected;
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Share2 className="h-4 w-4" /> Content 360</CardTitle>
        <CardDescription>Lets the "Publish to Content 360" button on a campaign post its pictures and Reel to your social accounts.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {connected && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="flex items-center gap-1.5 text-green-700"><CheckCircle2 className="h-4 w-4" /> Connected</span>
            <Button variant="outline" size="sm" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>Disconnect</Button>
          </div>
        )}
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); connect.mutate({ workspace, accessToken }); }}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Sign in to Content 360, open your dashboard, and copy the whole address from the top of the browser.</li>
            <li>
              Open <a href={TOKEN_PAGE} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">Access tokens <ExternalLink className="h-3 w-3" /></a>, create one, and copy it. Content 360 shows it only once.
            </li>
            <li>Paste both here. The token works like a password, so don't send it to anyone.</li>
          </ol>
          <div className="space-y-1.5">
            <Label htmlFor="c360-workspace">Dashboard address</Label>
            <Input id="c360-workspace" value={workspace} onChange={(e) => setWorkspace(e.target.value)} placeholder="https://app.content360.io/os/…" autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c360-token">Access token</Label>
            <Input id="c360-token" type="password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} autoComplete="new-password" spellCheck={false} />
          </div>
          <Button type="submit" disabled={!workspace.trim() || !accessToken.trim() || connect.isPending}>
            {connect.isPending ? <><Loader2 className="h-4 w-4 animate-spin" /> Checking…</> : connected ? "Replace the connection" : "Connect"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
