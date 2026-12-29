import { BUSINESS, BUSINESS_ADDRESS } from "@shared/publicPages";

const LINKS = [["/about", "About"], ["/contact", "Contact"], ["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"]];

/** Contact details, licenses and links for the pages anyone can open. */
export default function PublicFooter() {
  return (
    <div className="text-center text-xs text-gray-500 space-y-2">
      <p>
        <a href={BUSINESS.phoneHref} className="text-[#1F7B47] hover:underline">{BUSINESS.phone}</a>
        {" · "}
        <a href={`mailto:${BUSINESS.email}`} className="text-[#1F7B47] hover:underline">{BUSINESS.email}</a>
      </p>
      <p>{BUSINESS_ADDRESS}</p>
      <p>{BUSINESS.licenses}</p>
      <p className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {LINKS.map(([href, label]) => (
          <a key={href} href={href} className="text-[#1F7B47] hover:underline">{label}</a>
        ))}
      </p>
    </div>
  );
}
