import { useState } from "react";
import { ArrowLeft, Home as HomeIcon, Loader2, Plus, Trash2 } from "lucide-react";
import { Link, useLocation, useParams } from "wouter";
import { trpc } from "@/lib/trpc";
import { PropertyPageEditor } from "@/components/PropertyPageTab";
import { showError } from "@/components/PropertyHomeDialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ADDRESS_START = "freehomesearchutah.com/lp/";

/** Base pages: master lists of homes to copy onto clients' private pages. */
export default function BasePropertyPages() {
  const id = Number(useParams<{ id?: string }>().id);
  return id ? <BasePage key={id} pageId={id} /> : <BasePageList />;
}

function BasePageList() {
  const pages = trpc.propertyPages.basePages.useQuery();
  const [creating, setCreating] = useState(false);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold" style={{ fontFamily: "Raleway, sans-serif" }}>Property Pages</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            A base page is a list of homes you can copy onto any client's private page. Copy it from the Property Page tab on their lead.
          </p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus /> New base page</Button>
      </div>
      {pages.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="Loading" />}
      {pages.error && <p className="text-sm text-destructive">The pages didn't load. {pages.error.message}</p>}
      {pages.data?.length === 0 && (
        <Card className="border-0 shadow-sm">
          <CardContent className="space-y-2 py-10 text-center">
            <HomeIcon className="mx-auto h-9 w-9 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">No base pages yet.</p>
          </CardContent>
        </Card>
      )}
      <div className="grid gap-3">
        {pages.data?.map((p) => (
          <Link key={p.id} href={`/property-pages/${p.id}`} className="block rounded-xl bg-card p-4 shadow-sm hover:bg-accent">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{p.title}</span>
              {!p.isActive && <Badge variant="outline">Off</Badge>}
              <span className="ml-auto text-sm text-muted-foreground">{p.homes} {p.homes === 1 ? "home" : "homes"}</span>
            </div>
            <p className="break-all text-sm text-muted-foreground">{ADDRESS_START}{p.slug}</p>
          </Link>
        ))}
      </div>
      {creating && <CreateDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const landingPages = trpc.landingPages.list.useQuery();
  const taken = landingPages.data?.find((p) => p.slug === slug.trim());
  const create = trpc.propertyPages.createBase.useMutation({
    onSuccess: ({ id }) => { utils.propertyPages.basePages.invalidate(); navigate(`/property-pages/${id}`); },
    onError: showError,
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New base page</DialogTitle>
          <DialogDescription>It starts blank. Add homes to it next.</DialogDescription>
        </DialogHeader>
        <form id="base-form" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); create.mutate({ title, slug }); }}>
          <div className="space-y-1.5">
            <Label htmlFor="base-title">Name</Label>
            <Input id="base-title" maxLength={128} placeholder="Shown at the top of the page" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="base-slug">Address</Label>
            <div className="flex items-center gap-1">
              <span className="text-sm text-muted-foreground">{ADDRESS_START}</span>
              <Input id="base-slug" maxLength={128} placeholder="weber-homes" autoCapitalize="none" spellCheck={false} value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"))} />
            </div>
            {taken && (
              <p className="text-sm text-amber-700">
                Your landing page "{taken.title}" uses this address. Visitors will see this page instead, including anyone who clicks an ad that links there. The landing page isn't deleted.
              </p>
            )}
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="base-form" disabled={!title.trim() || !slug.trim() || create.isPending}>{create.isPending ? "Creating…" : "Create page"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BasePage({ pageId }: { pageId: number }) {
  const page = trpc.propertyPages.getBase.useQuery({ pageId });
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const remove = trpc.propertyPages.deleteBase.useMutation({
    onSuccess: () => { utils.propertyPages.basePages.invalidate(); navigate("/property-pages"); },
    onError: showError,
  });
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Button asChild variant="ghost" size="sm"><Link href="/property-pages"><ArrowLeft /> All base pages</Link></Button>
      {page.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="Loading" />}
      {page.error && <p className="text-sm text-destructive">The page didn't load. {page.error.message}</p>}
      {page.data === null && <p className="text-sm">This base page no longer exists.</p>}
      {page.data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-bold" style={{ fontFamily: "Raleway, sans-serif" }}>{page.data.title}</h1>
            <AlertDialog>
              <AlertDialogTrigger asChild><Button size="sm" variant="ghost" className="text-destructive"><Trash2 /> Delete page</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete {page.data.title}?</AlertDialogTitle>
                  <AlertDialogDescription>The page and its list of homes will be deleted. This can't be undone. Homes already copied to clients stay on their pages.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => remove.mutate({ pageId })}>Delete page</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
          <PropertyPageEditor page={page.data} firstName={null} />
        </>
      )}
    </div>
  );
}
