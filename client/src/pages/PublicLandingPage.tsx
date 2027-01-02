import { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useLocation, useParams } from "wouter";
import { sameOriginUrl, templateBaseUrl } from "@shared/landingHosts";
import { placeFormMount } from "@shared/embeddedForm";
import { Loader2, Calendar, Clock } from "lucide-react";
import { captureAttribution, getAttribution, toSubmitPayload, type Attribution } from "@/lib/attribution";
import {
  initPixel, trackPageView, trackConversion,
  detectPixelInMarkup, adoptExternalPixel, pageViewEventId,
} from "@/lib/metaPixel";
import HomeSearchPage from "./HomeSearchPage";
import { consentSatisfied, type ConsentPage } from "@shared/landingConsent";

const TEMPLATE_HEAD_ATTR = "data-alta-template-head";
const EMBEDDED_FORM_CLASS = "alta-crm-embedded-form";
const EMBEDDED_FORM_CARD_CLASS = "alta-crm-embedded-form-card";
const EMBEDDED_FORM_RESET_CSS = `
  .${EMBEDDED_FORM_CLASS} {
    color: #111827;
    font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    line-height: 1.5;
    text-align: left;
  }
  .${EMBEDDED_FORM_CLASS} * {
    box-sizing: border-box;
  }
  .${EMBEDDED_FORM_CLASS} > div,
  .${EMBEDDED_FORM_CLASS} > div > div {
    width: 100% !important;
    max-width: 28rem !important;
  }
  .${EMBEDDED_FORM_CLASS} .${EMBEDDED_FORM_CARD_CLASS} {
    background: rgba(255, 255, 255, 0.95) !important;
    border: 1px solid rgba(255, 255, 255, 0.2) !important;
    border-radius: 1rem !important;
    box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25) !important;
    color: #111827 !important;
    margin: 0 auto !important;
    max-width: 28rem !important;
    padding: 1.5rem !important;
    text-align: left !important;
    width: 100% !important;
  }
  @media (min-width: 768px) {
    .${EMBEDDED_FORM_CLASS} .${EMBEDDED_FORM_CARD_CLASS} {
      padding: 2rem !important;
    }
  }
  .${EMBEDDED_FORM_CLASS} h2,
  .${EMBEDDED_FORM_CLASS} p,
  .${EMBEDDED_FORM_CLASS} label,
  .${EMBEDDED_FORM_CLASS} span,
  .${EMBEDDED_FORM_CLASS} a,
  .${EMBEDDED_FORM_CLASS} div,
  .${EMBEDDED_FORM_CLASS} input,
  .${EMBEDDED_FORM_CLASS} button,
  .${EMBEDDED_FORM_CLASS} [role="combobox"] {
    font-family: inherit !important;
  }
  .${EMBEDDED_FORM_CLASS} h2 {
    color: #111827 !important;
    font-size: 1.125rem !important;
    font-weight: 700 !important;
    letter-spacing: 0 !important;
    line-height: 1.25 !important;
    margin: 0 !important;
    max-width: none !important;
    text-align: center !important;
  }
  .${EMBEDDED_FORM_CLASS} p {
    color: #6b7280 !important;
    font-size: 0.75rem !important;
    font-weight: 400 !important;
    letter-spacing: 0 !important;
    line-height: 1.625 !important;
    margin: 0 !important;
    max-width: none !important;
    text-align: left !important;
  }
  .${EMBEDDED_FORM_CLASS} .${EMBEDDED_FORM_CARD_CLASS} > div:first-child,
  .${EMBEDDED_FORM_CLASS} .${EMBEDDED_FORM_CARD_CLASS} > div:first-child p {
    text-align: center !important;
  }
  .${EMBEDDED_FORM_CLASS} label {
    color: #6b7280 !important;
    font-size: 0.75rem !important;
    font-weight: 600 !important;
    letter-spacing: 0.05em !important;
    line-height: 1rem !important;
    margin: 0 !important;
    max-width: none !important;
    text-align: left !important;
    text-transform: uppercase !important;
  }
  /* The consent checkboxes' labels are sentences, not field names. */
  .${EMBEDDED_FORM_CLASS} label[for="sms-consent"],
  .${EMBEDDED_FORM_CLASS} label[for="contact-optin"] {
    font-size: 0.75rem !important;
    font-weight: 400 !important;
    letter-spacing: 0 !important;
    line-height: 1.625 !important;
    text-transform: none !important;
  }
  .${EMBEDDED_FORM_CLASS} input {
    background: rgba(249, 250, 251, 0.8) !important;
    border: 1px solid #e5e7eb !important;
    border-radius: 0.375rem !important;
    box-shadow: none !important;
    color: #111827 !important;
    display: flex !important;
    font-size: 0.875rem !important;
    height: 2.5rem !important;
    line-height: 1.25rem !important;
    margin: 0.25rem 0 0 !important;
    padding: 0.5rem 0.75rem !important;
    text-align: left !important;
    width: 100% !important;
  }
  .${EMBEDDED_FORM_CLASS} input[type="checkbox"] {
    appearance: none !important;
    background: #ffffff !important;
    border: 1px solid #d1d5db !important;
    border-radius: 0.25rem !important;
    display: inline-flex !important;
    flex: 0 0 auto !important;
    height: 1rem !important;
    margin: 0.125rem 0 0 !important;
    min-height: 1rem !important;
    padding: 0 !important;
    width: 1rem !important;
  }
  .${EMBEDDED_FORM_CLASS} input[type="checkbox"]:checked {
    background: #111827 !important;
    border-color: #111827 !important;
  }
  .${EMBEDDED_FORM_CLASS} button {
    border: 0 !important;
    border-radius: 0.75rem !important;
    color: #ffffff !important;
    cursor: pointer !important;
    font-size: 1rem !important;
    font-weight: 600 !important;
    height: 3rem !important;
    line-height: 1.5rem !important;
    margin: 0 !important;
    padding: 0 1rem !important;
    text-align: center !important;
    text-decoration: none !important;
    text-transform: none !important;
    width: 100% !important;
  }
  .${EMBEDDED_FORM_CLASS} button[role="checkbox"] {
    align-items: center !important;
    background: #ffffff !important;
    border: 1px solid #d1d5db !important;
    border-radius: 0.25rem !important;
    color: #ffffff !important;
    cursor: pointer !important;
    display: inline-flex !important;
    flex: 0 0 1rem !important;
    height: 1rem !important;
    justify-content: center !important;
    margin: 0.125rem 0 0 !important;
    min-height: 1rem !important;
    padding: 0 !important;
    width: 1rem !important;
  }
  .${EMBEDDED_FORM_CLASS} button[role="checkbox"][data-state="checked"] {
    background: #1E4A36 !important;
    border-color: #1E4A36 !important;
    color: #ffffff !important;
  }
  .${EMBEDDED_FORM_CLASS} button[role="checkbox"] svg {
    display: block !important;
    height: 0.875rem !important;
    width: 0.875rem !important;
    stroke-width: 3 !important;
  }
  .${EMBEDDED_FORM_CLASS} .grid {
    display: grid !important;
  }
  .${EMBEDDED_FORM_CLASS} .flex {
    display: flex !important;
  }
  .${EMBEDDED_FORM_CLASS} .space-y-2 > :not([hidden]) ~ :not([hidden]) {
    margin-top: 0.5rem !important;
  }
  .${EMBEDDED_FORM_CLASS} .space-y-4 > :not([hidden]) ~ :not([hidden]) {
    margin-top: 1rem !important;
  }
  .${EMBEDDED_FORM_CLASS} a {
    color: inherit !important;
    text-decoration: underline !important;
  }
`;

function rewriteRelativeAssetUrls(root: ParentNode, baseUrl: string) {
  const attrs = ["src", "href", "poster"];
  const elements = root instanceof Element
    ? [root, ...Array.from(root.querySelectorAll("*"))]
    : Array.from(root.querySelectorAll("*"));

  elements.forEach((el) => {
    attrs.forEach((attr) => {
      const value = el.getAttribute(attr);
      if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return;
      try {
        el.setAttribute(attr, new URL(value, baseUrl).toString());
      } catch {
        // Leave invalid template URLs untouched so the browser handles them normally.
      }
    });
  });
}

function cloneHeadAsset(node: Element, baseUrl: string) {
  const clone = node.tagName.toLowerCase() === "script"
    ? document.createElement("script")
    : node.cloneNode(true) as HTMLElement;
  if (node.tagName.toLowerCase() === "script") {
    Array.from(node.attributes).forEach(attr => clone.setAttribute(attr.name, attr.value));
    clone.textContent = node.textContent;
  }
  clone.setAttribute(TEMPLATE_HEAD_ATTR, "true");
  rewriteRelativeAssetUrls(clone, baseUrl);
  return clone;
}

function runScripts(container: HTMLElement, baseUrl: string) {
  container.querySelectorAll("script").forEach((oldScript) => {
    const newScript = document.createElement("script");
    Array.from(oldScript.attributes).forEach(attr => newScript.setAttribute(attr.name, attr.value));
    rewriteRelativeAssetUrls(newScript, baseUrl);
    newScript.textContent = oldScript.textContent;
    oldScript.parentNode?.replaceChild(newScript, oldScript);
  });
}

export default function PublicLandingPage() {
  const params = useParams<{ slug: string }>();
  const [, navigate] = useLocation();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "" });
  const [smsConsent, setSmsConsent] = useState(false);
  const [contactOptIn, setContactOptIn] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  // Home Filter Search pages: the home whose form is open, and those already asked about.
  const [askingHomeId, setAskingHomeId] = useState<number | null>(null);
  const [askedHomeIds, setAskedHomeIds] = useState<number[]>([]);

  // ─── Embedded HTML state ───
  const htmlContainerRef = useRef<HTMLDivElement>(null);
  const [formMountPoint, setFormMountPoint] = useState<HTMLElement | null>(null);
  const [fetchedHtml, setFetchedHtml] = useState<string | null>(null);

  const { data: page, isLoading: pageLoading } = trpc.landingPages.getBySlug.useQuery({ slug: params.slug });
  const { data: mediaItems } = trpc.media.getForLandingPageBySlug.useQuery(
    { slug: params.slug },
    { enabled: !!params.slug }
  );

  // ─── Attribution + Meta Pixel ───
  // Click parameters are captured on mount, before anything can navigate away,
  // and travel with the form submission so the lead record knows which ad
  // produced it.
  const attributionRef = useRef<Attribution>({});
  const [attributionReady, setAttributionReady] = useState(false);
  useEffect(() => {
    attributionRef.current = captureAttribution();
    setAttributionReady(true);
  }, []);

  const { data: pixelConfig } = trpc.marketing.publicPixelConfig.useQuery(
    { slug: params.slug },
    { enabled: !!params.slug, staleTime: 5 * 60_000 }
  );
  const serverPageView = trpc.marketing.trackPageView.useMutation();

  // A pixel pasted into the page's own Tracking code box owns the pixel: it
  // initialises and sends PageView itself. Detected from the markup rather than
  // from window.fbq, because this effect runs before that markup is injected.
  const pastedPixelId = detectPixelInMarkup((page as any)?.headScripts);

  useEffect(() => {
    if (!attributionReady) return;

    const baseEventId = attributionRef.current.eventId;

    if (pastedPixelId) {
      // Hand over ownership. Conversions still go through the pasted snippet's
      // fbq with our eventID, so Lead de-duplication against the Conversions
      // API keeps working — only PageView is left entirely to the snippet,
      // since we cannot attach an eventID to one we did not fire.
      adoptExternalPixel(pastedPixelId);
      return;
    }

    if (!pixelConfig?.enabled || !pixelConfig.pixelId) return;
    initPixel(pixelConfig.pixelId);
    trackPageView(baseEventId ? pageViewEventId(baseEventId) : undefined);
    // Mirror the view server-side so a blocked pixel doesn't lose the visit.
    serverPageView.mutate({
      slug: params.slug,
      attribution: toSubmitPayload(attributionRef.current),
    });
    // Runs once per page once the pixel config and attribution are both ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixelConfig?.enabled, pixelConfig?.pixelId, attributionReady, params.slug, pastedPixelId]);

  // Browser-side conversion, sharing its event id with the server event so
  // Meta counts one conversion rather than two.
  const reportConversion = () => {
    const eventId = attributionRef.current.eventId;
    if (!eventId || !(pixelConfig?.enabled || pastedPixelId)) return;
    const realEstate = page?.purpose === "home_search" || page?.pageType === "prospective_re_client";
    trackConversion(pixelConfig?.eventName || "Lead", eventId, {
      content_name: page?.title,
      content_category: realEstate ? "real_estate_lead" : "mortgage_lead",
    });
  };

  // For forms inside an uploaded page (alta-form-embed.js and scripts like it),
  // which send their own sign-ups.
  useEffect(() => {
    window.AltaTracking = {
      // Cookies are re-read: the pixel sets them after the page has loaded.
      attribution: () => toSubmitPayload({ ...getAttribution(), eventId: attributionRef.current.eventId }),
      converted: reportConversion,
    };
    return () => { delete window.AltaTracking; };
  });

  const submitLead = trpc.leads.captureFromLandingPage.useMutation({
    onSuccess: (data, sent) => {
      reportConversion();
      if (sent.homeId) {
        // Stay on the search so they can keep looking.
        setAskedHomeIds((ids) => [...ids, sent.homeId!]);
        setAskingHomeId(null);
        return;
      }
      if (data.joinUrl) {
        window.sessionStorage.setItem(`lp:${params.slug}:joinUrl`, data.joinUrl);
      } else {
        window.sessionStorage.removeItem(`lp:${params.slug}:joinUrl`);
      }
      try {
        window.sessionStorage.setItem(`lp:${params.slug}:webinar`, data.webinarId ? "1" : "0");
      } catch { /* storage blocked: the thanks page falls back to neutral wording */ }
      navigate(sameOriginUrl(`/lp/${params.slug}/thanks`, window.location.origin));
    },
  });

  const enabledFields = useMemo(() => {
    if (!page?.enabledFields) return ["firstName", "lastName", "email", "phone"];
    return Array.isArray(page.enabledFields) ? page.enabledFields as string[] : ["firstName", "lastName", "email", "phone"];
  }, [page?.enabledFields]);

  const sessions = useMemo(() => {
    if (!page?.sessions) return [];
    return (page.sessions as any[]).filter(s => new Date(s.sessionDate) > new Date());
  }, [page?.sessions]);

  const foregroundLogos = useMemo(() =>
    mediaItems?.filter(m => m.placement === "foreground_logo" && m.media) || [], [mediaItems]);
  const foregroundImages = useMemo(() =>
    mediaItems?.filter(m => m.placement === "foreground_image" && m.media && m.media.fileUrl !== page?.artworkUrl) || [], [mediaItems, page?.artworkUrl]);

  const showField = (key: string) => enabledFields.includes(key);
  const getSessionValue = (session: any) => String(session.id);
  const selectedSession = sessions.find((session: any) => getSessionValue(session) === selectedSessionId);
  const formatSessionLabel = (session: any) => {
    const date = new Date(session.sessionDate);
    const datePart = date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
    const timePart = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return `${datePart} at ${timePart}${session.label ? ` - ${session.label}` : ""}`;
  };
  const isHomeSearch = page?.purpose === "home_search";
  const accentColor = isHomeSearch ? "#1345fe" : page?.accentColor || "#C9A84C";
  const hasHtmlBackground = !isHomeSearch && !!(page as any)?.backgroundHtmlUrl;
  const hasImageBackground = !!page?.artworkUrl && !hasHtmlBackground;
  const hasBackground = hasHtmlBackground || hasImageBackground;
  const logoSize = (page as any)?.logoSize ?? 64;

  // ─── Derived feature flags ───
  const formEmbedded = !!(page as any)?.formEmbedded && hasHtmlBackground;
  // Pages created before these columns existed read as undefined -> treat as on.
  const formEnabled = (page as any)?.formEnabled ?? true;
  const askSmsConsent = ((page as any)?.smsConsentEnabled ?? true) && showField("phone");
  // An uploaded HTML page with the form switched off is rendered inline, as-is,
  // rather than as a pointer-events-none iframe behind a floating card.
  const renderHtmlInline = hasHtmlBackground && (formEmbedded || !formEnabled);
  // Otherwise the uploaded HTML sits behind a floating form card. It is drawn
  // into this document too, not into an <iframe>: iOS Safari lays an iframe out
  // at its own width instead of the phone's, so the page's mobile media
  // queries never fire and the desktop layout is crushed onto the screen.
  const htmlBehindCard = hasHtmlBackground && !renderHtmlInline;
  // logoOnBackground only applies in non-embedded mode (embedded mode has the logo inside the form card in the HTML)
  const logoOnBackground = !!(page as any)?.logoOnHtmlBackground && hasHtmlBackground && !formEmbedded;

  useEffect(() => {
    if (!enabledFields.includes("sessionSelect")) {
      if (selectedSessionId) setSelectedSessionId("");
      return;
    }

    const sessionValues = sessions.map(getSessionValue);
    if (selectedSessionId && !sessionValues.includes(selectedSessionId)) {
      setSelectedSessionId("");
      return;
    }

    if (!selectedSessionId && sessionValues.length === 1) {
      setSelectedSessionId(sessionValues[0]);
    }
  }, [enabledFields, sessions, selectedSessionId]);

  // ─── Per-page tracking snippets (Meta pixel, Google tag, ...) ───
  // Parsed the same way as an uploaded page's <head>, so inline and external
  // scripts both execute. <noscript> fallbacks are dropped: the page needs JS anyway.
  const headScripts = ((page as any)?.headScripts as string | null | undefined)?.trim() || "";
  useEffect(() => {
    if (!headScripts) return;
    const markup = headScripts.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, "");
    const doc = new DOMParser().parseFromString(`<html><head>${markup}</head><body></body></html>`, "text/html");
    const nodes = [...Array.from(doc.head.children), ...Array.from(doc.body.children)]
      .map((node) => cloneHeadAsset(node, window.location.href));
    nodes.forEach((node) => document.head.appendChild(node));
    return () => nodes.forEach((node) => node.remove());
  }, [headScripts]);

  // ─── Fetch HTML for embedded mode ───
  useEffect(() => {
    if (!hasHtmlBackground) { setFetchedHtml(null); setFormMountPoint(null); return; }
    const url = (page as any)?.backgroundHtmlUrl as string;
    if (!url) return;
    fetch(url)
      .then(r => r.text())
      .then(html => setFetchedHtml(html))
      .catch(() => setFetchedHtml(""));
  }, [hasHtmlBackground, (page as any)?.backgroundHtmlUrl]);

  // ─── Render uploaded HTML body and locate form mount point ───
  useEffect(() => {
    if (fetchedHtml === null || !htmlContainerRef.current) return;
    const container = htmlContainerRef.current;
    const baseUrl = templateBaseUrl((page as any)?.backgroundHtmlUrl, document.baseURI);
    // No CRM form when it is off, floats above the page as a card, or the page
    // has its own form wired by Integrate Code.
    let modified = placeFormMount(fetchedHtml, { formEnabled, htmlBehindCard });

    // Replace {{alta_logo}} with actual logo img tags from the media library
    const logoHtml = foregroundLogos.map(item =>
      `<img src="${item.media!.fileUrl}" alt="${item.media!.label || ""}" style="height:${logoSize}px;width:auto;object-fit:contain;display:block;">`
    ).join("");
    modified = modified.replace(/\{\{alta_logo\}\}/g, logoHtml);

    const doc = new DOMParser().parseFromString(modified, "text/html");
    rewriteRelativeAssetUrls(doc, baseUrl);

    const headAssets = Array.from(doc.head.querySelectorAll(
      'style, link[rel~="stylesheet"], link[rel="preconnect"], link[rel="preload"], link[rel="modulepreload"], link[rel="dns-prefetch"], script'
    )).map((node) => cloneHeadAsset(node, baseUrl));
    headAssets.forEach((node) => document.head.appendChild(node));

    const formResetStyle = document.createElement("style");
    formResetStyle.setAttribute(TEMPLATE_HEAD_ATTR, "true");
    formResetStyle.textContent = EMBEDDED_FORM_RESET_CSS;
    document.head.appendChild(formResetStyle);
    headAssets.push(formResetStyle);

    container.className = `w-full min-h-screen ${doc.body.className || ""}`.trim();
    container.style.cssText = doc.body.getAttribute("style") || "";
    container.style.minHeight = container.style.minHeight || "100vh";
    container.innerHTML = doc.body.innerHTML;

    runScripts(container, baseUrl);

    const mountEl = htmlBehindCard ? null : (container.querySelector("#alta-crm-form-mount") as HTMLElement | null);
    setFormMountPoint(mountEl);

    return () => {
      headAssets.forEach((node) => node.remove());
      container.removeAttribute("style");
      container.className = "w-full min-h-screen";
      container.innerHTML = "";
      setFormMountPoint(null);
    };
  }, [fetchedHtml, foregroundLogos, logoSize, formEnabled, htmlBehindCard, (page as any)?.backgroundHtmlUrl]);

  if (pageLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1a1a2e]">
        <Loader2 className="h-8 w-8 text-white animate-spin" />
      </div>
    );
  }

  if (!page) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#1a1a2e]">
        <div className="text-center text-white">
          <h1 className="text-3xl font-bold" style={{ fontFamily: "Raleway, sans-serif" }}>Page Not Found</h1>
          <p className="text-white/60 mt-2">This landing page does not exist or has been deactivated.</p>
        </div>
      </div>
    );
  }

  const handleSubmit = () => {
    const webinarSessionId = /^\d+$/.test(selectedSessionId) ? Number(selectedSessionId) : undefined;
    submitLead.mutate({
      slug: params.slug,
      firstName: form.firstName,
      lastName: form.lastName,
      email: form.email,
      phone: form.phone || undefined,
      smsConsent: askSmsConsent && smsConsent,
      contactOptIn,
      webinarSessionId,
      homeId: isHomeSearch ? askingHomeId ?? undefined : undefined,
      attribution: toSubmitPayload(attributionRef.current),
    });
  };

  const isFormValid = form.firstName && form.lastName && form.email &&
    (!showField("sessionSelect") || !sessions.length || selectedSessionId) &&
    consentSatisfied(page as ConsentPage, { smsConsent, contactOptIn, phone: form.phone });

  const embeddedTextStyle = formEmbedded
    ? {
        fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        letterSpacing: 0,
        lineHeight: 1.6,
        margin: 0,
        maxWidth: "none",
        textAlign: "left" as const,
      }
    : undefined;
  const embeddedHeadingStyle = formEmbedded
    ? {
        fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        fontSize: "18px",
        fontWeight: 700,
        letterSpacing: 0,
        lineHeight: 1.25,
        margin: 0,
        maxWidth: "none",
        textAlign: "center" as const,
      }
    : undefined;
  const embeddedSmallCopyStyle = formEmbedded
    ? {
        ...embeddedTextStyle,
        color: "#6b7280",
        fontSize: "12px",
        fontWeight: 400,
      }
    : undefined;
  const embeddedLabelStyle = formEmbedded
    ? {
        ...embeddedTextStyle,
        color: "#6b7280",
        fontSize: "12px",
        fontWeight: 600,
        letterSpacing: "0.05em",
        lineHeight: "16px",
        textTransform: "uppercase" as const,
      }
    : undefined;
  const embeddedConsentLabelStyle = formEmbedded
    ? {
        ...embeddedTextStyle,
        color: "#6b7280",
        fontSize: "12px",
        fontWeight: 400,
        lineHeight: 1.5,
        textTransform: "none" as const,
      }
    : undefined;

  // ─── Form card content (shared between normal and embedded modes) ───
  const formCardContent = (
    <div
      className={isHomeSearch ? undefined : `${EMBEDDED_FORM_CARD_CLASS} bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl p-6 md:p-8 border border-white/20`}
      style={formEmbedded ? { fontFamily: embeddedTextStyle?.fontFamily, textAlign: "left" } : undefined}
    >
      {/* Logo — shown inside the card in normal mode; embedded templates provide their own page branding. */}
      {!formEmbedded && !isHomeSearch && foregroundLogos.length > 0 && (
        <div className="flex items-center justify-center gap-4 mb-4">
          {foregroundLogos.map((item) => (
            <img key={item.mediaId} src={item.media!.fileUrl} alt={item.media!.label || ""} style={{ height: `${logoSize}px` }} className="object-contain" />
          ))}
        </div>
      )}
      {!formEmbedded && !isHomeSearch && (page.headline || page.title) && (
        <div className="text-center mb-4">
          <h2 className="text-lg font-bold text-gray-900 leading-tight" style={embeddedHeadingStyle ?? { fontFamily: "Raleway, sans-serif" }}>
            {page.headline || page.title}
          </h2>
          {page.subheadline && <p className="text-sm text-gray-500 mt-1" style={embeddedSmallCopyStyle}>{page.subheadline}</p>}
        </div>
      )}
      <div className="space-y-4">
        {(showField("firstName") || showField("lastName")) && (
          <div className="grid grid-cols-2 gap-3">
            {showField("firstName") && (
              <div>
                <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500" style={embeddedLabelStyle}>First Name *</Label>
                <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="John" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
              </div>
            )}
            {showField("lastName") && (
              <div>
                <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500" style={embeddedLabelStyle}>Last Name *</Label>
                <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} placeholder="Doe" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
              </div>
            )}
          </div>
        )}
        {showField("email") && (
          <div>
            <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500" style={embeddedLabelStyle}>Email *</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="john@example.com" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
          </div>
        )}
        {showField("phone") && (
          <div>
            <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500" style={embeddedLabelStyle}>Phone Number</Label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(555) 123-4567" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
          </div>
        )}
        {showField("sessionSelect") && sessions.length > 0 && (
          <div>
            <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500" style={embeddedLabelStyle}>Select Seminar Date *</Label>
            <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
              <SelectTrigger className="mt-1 bg-gray-50/80 border-gray-200 text-gray-900">
                <span className="flex-1 truncate text-left text-gray-900" style={{ color: "#111827" }}>
                  {selectedSession ? formatSessionLabel(selectedSession) : "Choose a date..."}
                </span>
              </SelectTrigger>
              <SelectContent>
                {sessions.map((s: any) => (
                  <SelectItem key={getSessionValue(s)} value={getSessionValue(s)} textValue={formatSessionLabel(s)}>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5" />
                      <span>
                        {formatSessionLabel(s).replace(/ - .+$/, "")}
                      </span>
                      {s.label && <span className="text-muted-foreground">— {s.label}</span>}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {askSmsConsent && (
          <div className="space-y-2 pt-1 font-sans">
            <div className="flex items-start gap-2.5">
              <Checkbox id="sms-consent" checked={smsConsent} onCheckedChange={(v) => setSmsConsent(v === true)} className="mt-0.5 flex-shrink-0" />
              <label htmlFor="sms-consent" className="text-xs font-normal text-gray-500 leading-relaxed cursor-pointer" style={embeddedConsentLabelStyle}>
                By checking this box, I consent to receive recurring automated and non-automated SMS text messages from Alta Mortgage Group and Equity Real Estate at the mobile number provided above. Messages may include event reminders, follow-up information, mortgage and real estate updates, and appointment confirmations. Consent is not a condition of any purchase.
              </label>
            </div>
            <p className="text-xs font-normal text-gray-500 leading-relaxed pl-7" style={embeddedSmallCopyStyle ? { ...embeddedSmallCopyStyle, paddingLeft: "1.75rem" } : undefined}>
              <span className="font-semibold">Message frequency varies.</span> Message &amp; data rates may apply. Reply <span className="font-semibold">STOP</span> to cancel at any time. Reply <span className="font-semibold">HELP</span> for help. Mobile carriers are not liable for delayed or undelivered messages. No mobile information will be shared with third parties for marketing purposes. View our{" "}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-600" style={{ color: accentColor }}>Privacy Policy</a>{" "}and{" "}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-600" style={{ color: accentColor }}>Terms of Service</a>.
            </p>
          </div>
        )}
        {(showField("optIn") || page.showOptIn) && (
          <div className="flex items-start gap-2.5">
            <Checkbox id="contact-optin" checked={contactOptIn} onCheckedChange={(v) => setContactOptIn(v === true)} className="mt-0.5" />
            <label htmlFor="contact-optin" className="text-xs text-gray-500 leading-relaxed cursor-pointer" style={embeddedConsentLabelStyle}>
              {page.optInLabel || (page.webinarId ? "I agree to receive communications about this event and future opportunities" : "I agree to receive communications about my request and future opportunities")}
            </label>
          </div>
        )}
        <Button
          className="w-full h-12 text-base font-semibold text-white shadow-lg hover:shadow-xl hover:scale-[1.01] active:scale-[0.99] transition-all rounded-xl"
          style={{ backgroundColor: accentColor }}
          disabled={!isFormValid || submitLead.isPending}
          onClick={handleSubmit}
        >
          {submitLead.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : (page.ctaText || "Register Now")}
        </Button>
      </div>
    </div>
  );

  if (isHomeSearch) {
    return (
      <HomeSearchPage
        page={page}
        asking={askingHomeId}
        onAsk={(id) => { submitLead.reset(); setAskingHomeId(id); }}
        asked={askedHomeIds}
        form={formEnabled ? (
          <>
            {formCardContent}
            {submitLead.error && <p role="alert" className="mt-3 text-sm text-red-700">Your request didn't send. {submitLead.error.message.startsWith("[") ? "Check your name and email." : submitLead.error.message}</p>}
          </>
        ) : null}
      />
    );
  }

  // ═══════════════════════════════════════════════════════════
  // EMBEDDED MODE — HTML template is rendered as page content,
  // form is portalled into {{alta_form}} placeholder
  // ═══════════════════════════════════════════════════════════
  if (renderHtmlInline) {
    return (
      <div className="w-full min-h-screen">
        {/* Full-page HTML rendered via innerHTML */}
        <div ref={htmlContainerRef} className="w-full min-h-screen" />
        {/* Portal form into the #alta-crm-form-mount element */}
        {formEnabled && formMountPoint && createPortal(
          <div className={`${EMBEDDED_FORM_CLASS} p-4 flex justify-center`}>
            <div className="w-full max-w-md">
              {formCardContent}
            </div>
          </div>,
          formMountPoint
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════
  // NORMAL MODE — floating glass card over background
  // ═══════════════════════════════════════════════════════════
  return (
    <div className="min-h-screen relative">
      {/* ─── Full-bleed background ─── */}
      {htmlBehindCard && (
        <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none" aria-hidden="true">
          <div ref={htmlContainerRef} className="w-full min-h-screen" />
        </div>
      )}
      {hasImageBackground && (
        <div className="fixed inset-0 z-0">
          <img src={page.artworkUrl!} alt="" className="w-full h-full object-cover" style={{ objectPosition: (page as any).artworkPosition || "center" }} />
          <div className="absolute inset-0 backdrop-blur-[1px]" style={{ backgroundColor: `rgba(0,0,0,${page.bgOverlayOpacity != null ? Number(page.bgOverlayOpacity) : 0.5})` }} />
        </div>
      )}
      {!hasBackground && (
        <div className="fixed inset-0 z-0 bg-gradient-to-br from-[#2A5B3F] via-[#1F7B47] to-[#165E2E]" />
      )}

      {/* ─── Logo overlaid on HTML background (top of page) ─── */}
      {logoOnBackground && foregroundLogos.length > 0 && (
        <div className="fixed top-0 left-0 right-0 z-20 flex justify-center items-center gap-4 px-6 py-5 pointer-events-none">
          {foregroundLogos.map((item) => (
            <img
              key={item.mediaId}
              src={item.media!.fileUrl}
              alt={item.media!.label || ""}
              style={{ height: `${logoSize}px` }}
              className="object-contain drop-shadow-lg"
            />
          ))}
        </div>
      )}

      {/* ─── Foreground content ─── */}
      <div className={`relative z-10 min-h-screen flex flex-col items-center justify-center px-4 py-8 md:py-12 ${logoOnBackground && foregroundLogos.length > 0 ? "pt-24" : ""}`}>

        {/* Available sessions preview */}
        {sessions.length > 0 && !showField("sessionSelect") && (
          <div className="mb-6 space-y-2 w-full max-w-md">
            {sessions.slice(0, 3).map((s: any) => (
              <div key={s.id} className="flex items-center gap-3 text-white text-sm bg-white/10 backdrop-blur-md rounded-xl px-4 py-3 border border-white/10">
                <Calendar className="h-4 w-4 flex-shrink-0" style={{ color: accentColor }} />
                <span className="flex-1">{new Date(s.sessionDate).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</span>
                <Clock className="h-4 w-4 flex-shrink-0" style={{ color: accentColor }} />
                <span>{new Date(s.sessionDate).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
              </div>
            ))}
          </div>
        )}

        {/* Registration form card. Over uploaded HTML, the page's own CSS is
            global, so the card gets the same reset as an embedded form. */}
        {formEnabled && (
        <div className={`w-full max-w-md ${htmlBehindCard ? EMBEDDED_FORM_CLASS : ""}`}>
          {/* When logo is shown on the background, hide it inside the card to avoid duplication */}
          {logoOnBackground && foregroundLogos.length > 0
            ? (() => {
                // Clone formCardContent without the logo block by re-rendering without logos
                const noLogoCard = (
                  <div className="bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl p-6 md:p-8 border border-white/20">
                    {(page.headline || page.title) && (
                      <div className="text-center mb-4">
                        <h2 className="text-lg font-bold text-gray-900 leading-tight" style={{ fontFamily: "Raleway, sans-serif" }}>
                          {page.headline || page.title}
                        </h2>
                        {page.subheadline && <p className="text-sm text-gray-500 mt-1">{page.subheadline}</p>}
                      </div>
                    )}
                    <div className="space-y-4">
                      {(showField("firstName") || showField("lastName")) && (
                        <div className="grid grid-cols-2 gap-3">
                          {showField("firstName") && (
                            <div>
                              <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500">First Name *</Label>
                              <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="John" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
                            </div>
                          )}
                          {showField("lastName") && (
                            <div>
                              <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500">Last Name *</Label>
                              <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} placeholder="Doe" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
                            </div>
                          )}
                        </div>
                      )}
                      {showField("email") && (
                        <div>
                          <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500">Email *</Label>
                          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="john@example.com" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
                        </div>
                      )}
                      {showField("phone") && (
                        <div>
                          <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500">Phone Number</Label>
                          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(555) 123-4567" className="mt-1 bg-gray-50/80 border-gray-200 focus:border-gray-400 text-gray-900" />
                        </div>
                      )}
                      {showField("sessionSelect") && sessions.length > 0 && (
                        <div>
                          <Label className="text-xs font-semibold uppercase tracking-wider text-gray-500">Select Seminar Date *</Label>
                          <Select value={selectedSessionId} onValueChange={setSelectedSessionId}>
                            <SelectTrigger className="mt-1 bg-gray-50/80 border-gray-200 text-gray-900">
                              <span className="flex-1 truncate text-left text-gray-900" style={{ color: "#111827" }}>
                                {selectedSession ? formatSessionLabel(selectedSession) : "Choose a date..."}
                              </span>
                            </SelectTrigger>
                            <SelectContent>
                              {sessions.map((s: any) => (
                                <SelectItem key={getSessionValue(s)} value={getSessionValue(s)} textValue={formatSessionLabel(s)}>
                                  <div className="flex items-center gap-2">
                                    <Calendar className="h-3.5 w-3.5" />
                                    <span>{formatSessionLabel(s).replace(/ - .+$/, "")}</span>
                                    {s.label && <span className="text-muted-foreground">— {s.label}</span>}
                                  </div>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {askSmsConsent && (
                        <div className="space-y-2 pt-1">
                          <div className="flex items-start gap-2.5">
                            <Checkbox id="sms-consent" checked={smsConsent} onCheckedChange={(v) => setSmsConsent(v === true)} className="mt-0.5 flex-shrink-0" />
                            <label htmlFor="sms-consent" className="text-xs text-gray-500 leading-relaxed cursor-pointer">
                              By checking this box, I consent to receive recurring automated and non-automated SMS text messages from Alta Mortgage Group and Equity Real Estate at the mobile number provided above. Messages may include event reminders, follow-up information, mortgage and real estate updates, and appointment confirmations. Consent is not a condition of any purchase.
                            </label>
                          </div>
                          <p className="text-[10px] text-gray-400 leading-relaxed pl-7">
                            <strong>Message frequency varies.</strong> Message &amp; data rates may apply. Reply <strong>STOP</strong> to cancel at any time. Reply <strong>HELP</strong> for help. Mobile carriers are not liable for delayed or undelivered messages. No mobile information will be shared with third parties for marketing purposes. View our{" "}
                            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-600" style={{ color: accentColor }}>Privacy Policy</a>{" "}and{" "}
                            <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-600" style={{ color: accentColor }}>Terms of Service</a>.
                          </p>
                        </div>
                      )}
                      {(showField("optIn") || page.showOptIn) && (
                        <div className="flex items-start gap-2.5">
                          <Checkbox id="contact-optin" checked={contactOptIn} onCheckedChange={(v) => setContactOptIn(v === true)} className="mt-0.5" />
                          <label htmlFor="contact-optin" className="text-xs text-gray-500 leading-relaxed cursor-pointer">
                            {page.optInLabel || (page.webinarId ? "I agree to receive communications about this event and future opportunities" : "I agree to receive communications about my request and future opportunities")}
                          </label>
                        </div>
                      )}
                      <Button
                        className="w-full h-12 text-base font-semibold text-white shadow-lg hover:shadow-xl hover:scale-[1.01] active:scale-[0.99] transition-all rounded-xl"
                        style={{ backgroundColor: accentColor }}
                        disabled={!isFormValid || submitLead.isPending}
                        onClick={handleSubmit}
                      >
                        {submitLead.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : (page.ctaText || "Register Now")}
                      </Button>
                    </div>
                  </div>
                );
                return noLogoCard;
              })()
            : formCardContent
          }
        </div>
        )}

        {/* Footer */}
        <div className="text-center text-white/40 text-xs mt-8 space-y-1" style={{ textShadow: "0 1px 4px rgba(0,0,0,0.3)" }}>
          <p>&copy; {new Date().getFullYear()} Alta Mortgage Group &amp; Equity Real Estate. All rights reserved.</p>
          <p>
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-white/70 transition-colors">Privacy Policy</a>
            {" · "}
            <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-white/70 transition-colors">Terms of Service</a>
          </p>
        </div>
      </div>
    </div>
  );
}
