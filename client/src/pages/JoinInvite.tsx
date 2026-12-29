import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Building2, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, User } from "lucide-react";

/** Where an invited team member creates their account, from the link an admin sent them. */
export default function JoinInvite({ token }: { token: string }) {
  const info = trpc.auth.inviteInfo.useQuery({ token }, { retry: false });
  const [name, setName] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const accept = trpc.auth.acceptInvite.useMutation({
    onSuccess: () => {
      setDone(true);
      setTimeout(() => window.location.replace("/"), 1200);
    },
    onError: (err) => setError(err.message),
  });

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2">
          <div className="w-10 h-10 rounded-lg bg-brand-green flex items-center justify-center">
            <Building2 className="w-6 h-6 text-white" />
          </div>
          <span className="text-2xl font-bold text-foreground font-heading">Clarke &amp; Associates</span>
        </div>
        {children}
      </div>
    </div>
  );

  if (done) {
    return shell(
      <Card className="text-center p-8 space-y-4">
        <CheckCircle2 className="w-16 h-16 text-brand-green mx-auto" />
        <h2 className="text-xl font-bold font-heading">Welcome aboard!</h2>
        <p className="text-muted-foreground">Opening the CRM…</p>
      </Card>,
    );
  }

  if (info.isLoading) {
    return shell(
      <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>,
    );
  }

  if (!info.data || !info.data.valid) {
    return shell(
      <Card className="p-6 space-y-4 text-center">
        <h2 className="text-lg font-semibold">Invite unavailable</h2>
        <p className="text-sm text-muted-foreground">
          {info.data && !info.data.valid ? info.data.reason : "This invite link isn't valid. Ask your admin for a new one."}
        </p>
        <a href="/login" className="text-brand-green hover:underline text-sm font-medium">Go to sign in</a>
      </Card>,
    );
  }

  const invite = info.data;
  const displayName = name ?? invite.name ?? "";

  return shell(
    <Card className="border shadow-md">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-xl font-heading">Create your account</CardTitle>
        <CardDescription>
          You've been invited to the CRM{invite.role === "admin" ? " as an admin" : ""}. Choose a password to finish.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            if (password !== confirm) { setError("Passwords do not match"); return; }
            accept.mutate({ token, name: displayName.trim(), password });
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input id="email" value={invite.email} readOnly className="pl-9 bg-muted/40" autoComplete="username" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="name">Full name</Label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input id="name" value={displayName} onChange={(e) => setName(e.target.value)} className="pl-9" required autoComplete="name" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                id="password"
                type={show ? "text" : "password"}
                placeholder="Min. 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-9 pr-10"
                required
                minLength={8}
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm">Confirm password</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                id="confirm"
                type={show ? "text" : "password"}
                placeholder="Repeat password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="pl-9"
                required
                autoComplete="new-password"
              />
            </div>
          </div>
          <Button type="submit" className="w-full bg-brand-green hover:bg-brand-green/90 text-white" disabled={accept.isPending}>
            {accept.isPending ? "Creating account…" : "Create account"}
          </Button>
        </form>
        <p className="text-center text-xs text-muted-foreground">
          Already have an account?{" "}
          <a href="/login" className="text-brand-green hover:underline font-medium">Sign in</a>
        </p>
      </CardContent>
    </Card>,
  );
}
