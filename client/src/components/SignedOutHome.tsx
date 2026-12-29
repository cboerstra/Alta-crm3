import { BUSINESS, HOME_INTRO } from "@shared/publicPages";
import PublicFooter from "./PublicFooter";
import { Button } from "./ui/button";

/**
 * What visitors see before signing in. The server also puts it in the homepage
 * HTML, so it must not depend on the browser (see server/agentReady.ts).
 */
export default function SignedOutHome({ signInHref = "/login" }: { signInHref?: string }) {
  return (
    <div className="flex items-center justify-center min-h-screen p-4 bg-gradient-to-br from-brand-green-dark via-brand-green to-brand-green-light">
      <div className="flex flex-col items-center gap-6 p-8 sm:p-10 max-w-md w-full bg-white/95 backdrop-blur-sm rounded-2xl shadow-2xl">
        <div className="flex flex-col items-center gap-2">
          <img src="/alta-logo.png" alt="Alta Mortgage Group" className="h-24 w-auto mb-2" />
          <p className="text-xs font-medium text-brand-gold tracking-widest uppercase">Clarke &amp; Associates · CRM</p>
        </div>
        <div className="text-center">
          <h1 className="text-lg font-semibold text-gray-800">Alta Mortgage Group CRM</h1>
          <p className="text-sm text-gray-500 mt-1">{HOME_INTRO}</p>
        </div>
        <Button
          asChild
          size="lg"
          className="w-full bg-brand-green hover:bg-brand-green-dark text-white shadow-lg hover:shadow-xl transition-all text-base font-semibold"
        >
          <a href={signInHref}>Sign in</a>
        </Button>
        <p className="text-sm text-gray-500 text-center">
          Looking for a home loan? Visit{" "}
          <a href={BUSINESS.website} className="text-[#1F7B47] underline">www.altamortgagegroup.net</a>.
        </p>
        <div className="w-16 h-1 rounded-full bg-brand-gold" />
        <PublicFooter />
      </div>
    </div>
  );
}
