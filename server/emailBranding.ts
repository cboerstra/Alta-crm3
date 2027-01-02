const APP_URL = (process.env.APP_URL || "https://altamortgagecrm.net").replace(/\/$/, "");

/**
 * The FreeHomeSearchUtah.com logo across the top of an email. A PNG because mail
 * apps don't show SVGs, with a clear background so that dark mode, which turns
 * the white header dark, doesn't leave a white box around it.
 */
export const FREE_HOME_SEARCH_HEADER =
  `<div style="background:#ffffff;padding:16px 18px;border-bottom:4px solid #1345FE;text-align:center"><a href="https://freehomesearchutah.com/" style="text-decoration:none"><img src="${APP_URL}/fhsu-logo.png" alt="FreeHomeSearchUtah.com" width="300" style="width:300px;max-width:100%;height:auto;border:0"></a></div>`;
