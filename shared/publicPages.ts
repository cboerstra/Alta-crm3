/**
 * The business facts and public pages of altamortgagecrm.net, shared by the
 * pages themselves and by what search engines and AI agents read (sitemap,
 * llms.txt, JSON-LD, MCP). The facts match www.altamortgagegroup.net.
 */

export const SITE_URL = "https://altamortgagecrm.net";

export const BUSINESS = {
  name: "Alta Mortgage Group",
  legalName: "Clarke and Associates",
  website: "https://www.altamortgagegroup.net",
  phone: "(801) 628-9400",
  phoneHref: "tel:+18016289400",
  phoneE164: "+1-801-628-9400",
  email: "info@altamortgagegroup.net",
  street: "4824 S 6150 W",
  city: "Hooper",
  state: "UT",
  zip: "84315",
  hours: "Monday to Friday, 9:00 AM to 8:00 PM",
  counties: ["Weber", "Davis", "Box Elder", "Morgan"],
  licenses: "Alta Mortgage Group NMLS 565137 · Scott Boerstra, Broker/Manager, NMLS 258624 · Equal Housing Opportunity",
  profiles: [
    "https://www.facebook.com/AltaMortgageGroupUtah/",
    "https://www.instagram.com/alta_mortgage_group/",
  ],
};

export const BUSINESS_ADDRESS = `${BUSINESS.street}, ${BUSINESS.city}, ${BUSINESS.state} ${BUSINESS.zip}`;

export const HOME_INTRO =
  "This is the client management platform for Alta Mortgage Group, a Utah mortgage broker serving Weber, Davis, Box Elder and Morgan counties. Our staff use it to look after clients, loan applications, webinars and appointments.";

export const ABOUT_PARAGRAPHS = [
  "Alta Mortgage Group is a Utah mortgage broker that helps families in Weber, Davis, Box Elder and Morgan counties with home purchases, refinancing and home equity loans. As an independent broker, we compare loan options from multiple wholesale lenders and handle your loan from application to closing. The lender you choose funds the loan.",
  "Scott Boerstra is the Broker/Manager. The company opened in Sandy, Utah in 1997 and moved to Hooper in Weber County in 2002. Scott is also a licensed real estate agent with Equity Real Estate.",
  "Alta Mortgage Group is a dba of Clarke and Associates. This website, altamortgagecrm.net, is where our staff manage client files, webinar registrations and appointments. Loan information, calculators and the online application are on our main website, www.altamortgagegroup.net.",
];

export type PublicPage = {
  path: string;
  /** Page title; the homepage keeps the one in index.html, which staff see on their tab. */
  title?: string;
  name: string;
  description: string;
  /** When the page's words last changed (sitemap <lastmod>). */
  updated: string;
};

/** Pages meant to be found and read. /sms-optin is left out: it is a sample form for carrier review. */
export const PUBLIC_PAGES: PublicPage[] = [
  {
    path: "/",
    name: "Home",
    description: "Client management platform for Alta Mortgage Group, a Utah mortgage broker serving Weber, Davis, Box Elder and Morgan counties. Staff sign-in and contact details.",
    updated: "2026-12-28",
  },
  {
    path: "/about",
    title: "About | Alta Mortgage Group",
    name: "About",
    description: "Alta Mortgage Group is an independent Utah mortgage broker, in business since 1997, led by Broker/Manager Scott Boerstra.",
    updated: "2026-12-28",
  },
  {
    path: "/contact",
    title: "Contact | Alta Mortgage Group",
    name: "Contact",
    description: "Phone, email, address and office hours for Alta Mortgage Group in Hooper, Utah.",
    updated: "2026-12-28",
  },
  {
    path: "/privacy",
    title: "Privacy Policy | Alta Mortgage Group",
    name: "Privacy Policy",
    description: "How we collect, use and protect personal information, including phone numbers given for text messages.",
    updated: "2026-09-13",
  },
  {
    path: "/terms",
    title: "Terms of Service | Alta Mortgage Group",
    name: "Terms of Service",
    description: "Terms for our events, services and text messaging program, including how to opt in and opt out.",
    updated: "2026-09-13",
  },
];

export const CONTACT_MARKDOWN = [
  `- Phone: ${BUSINESS.phone}`,
  `- Email: ${BUSINESS.email}`,
  `- Address: ${BUSINESS_ADDRESS}`,
  `- Hours: ${BUSINESS.hours}`,
  `- Website: ${BUSINESS.website}`,
  `- Licenses: ${BUSINESS.licenses}`,
].join("\n");

export const PAGE_LINKS_MARKDOWN = PUBLIC_PAGES
  .map((p) => `- [${p.name}](${SITE_URL}${p.path}): ${p.description}`)
  .join("\n");
