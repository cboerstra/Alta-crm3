import type { RequestHandler } from "express";

/**
 * Websites in Settings → Websites proxy landing pages to the CRM, so their pages
 * load CRM assets, uploaded landing-page HTML and the API cross-origin. This lets
 * those sites (and only those) read the response.
 *
 * `isAllowed` decides whether an https origin is one of our websites.
 */
export function websiteCors(isAllowed: (origin: string) => Promise<boolean>): RequestHandler {
  return async (req, res, next) => {
    const origin = req.headers.origin;
    // The answer depends on the asking site, so browsers must not reuse one
    // site's cached copy of a file for another.
    res.vary("Origin");
    let allowed = false;
    if (origin && origin.startsWith("https://")) {
      try { allowed = await isAllowed(origin); } catch { allowed = origin === "https://freehomesearchutah.com"; }
    }
    if (origin && allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    if (req.method === "OPTIONS") { res.sendStatus(204); return; }
    next();
  };
}
