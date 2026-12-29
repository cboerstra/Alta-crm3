/**
 * Every page address the app has, as written in client/src/App.tsx. The server
 * answers anything else with a 404 (a test checks the two lists match).
 */
const APP_PATHS = [
  "/", "/login", "/setup", "/join/:token",
  "/about", "/contact", "/privacy", "/terms", "/sms-optin",
  "/lp/:slug", "/lp/:slug/thanks", "/schedule/:slug",
  "/leads", "/leads/:id", "/applications", "/applications/:ref", "/pipeline",
  "/webinars", "/webinars/:id", "/landing-pages", "/property-pages", "/property-pages/:id",
  "/ad-campaigns", "/ad-campaigns/:id", "/audiences", "/templates", "/automations",
  "/marketing", "/scheduling", "/deals", "/revenue", "/sms-inbox", "/agent-contacts",
  "/campaigns", "/mortgage-clients", "/users", "/settings", "/payroll", "/api-keys",
];

const patterns = APP_PATHS.map((p) => new RegExp(`^${p.replace(/\/$/, "").replace(/:\w+/g, "[^/]+")}/?$`, "i"));

export function isAppPath(path: string): boolean {
  return patterns.some((p) => p.test(path));
}
