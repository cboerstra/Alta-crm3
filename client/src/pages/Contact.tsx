import { BUSINESS } from "@shared/publicPages";
import PublicFooter from "../components/PublicFooter";

const link = "text-[#1F7B47] underline";

export default function Contact() {
  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-3xl mx-auto px-6 py-12">
        <div className="mb-10 border-b pb-6">
          <a href="/" className="text-sm font-semibold uppercase tracking-widest text-[#1F7B47]">Alta Mortgage Group</a>
          <h1 className="text-3xl font-bold text-gray-900 mt-1">Contact Alta Mortgage Group</h1>
        </div>
        <dl className="grid sm:grid-cols-[8rem_1fr] gap-x-6 gap-y-1 sm:gap-y-4 text-gray-700 [&>dt]:font-semibold [&>dt]:text-gray-900 [&>dd]:mb-3 sm:[&>dd]:mb-0">
          <dt>Phone</dt>
          <dd><a href={BUSINESS.phoneHref} className={link}>{BUSINESS.phone}</a></dd>
          <dt>Email</dt>
          <dd><a href={`mailto:${BUSINESS.email}`} className={link}>{BUSINESS.email}</a></dd>
          <dt>Address</dt>
          <dd>{BUSINESS.street}<br />{BUSINESS.city}, {BUSINESS.state} {BUSINESS.zip}</dd>
          <dt>Hours</dt>
          <dd>{BUSINESS.hours}</dd>
          <dt>Home loans</dt>
          <dd>To get pre-approved or apply online, visit <a href={BUSINESS.website} className={link}>www.altamortgagegroup.net</a>.</dd>
        </dl>
        <div className="mt-12 pt-6 border-t"><PublicFooter /></div>
      </div>
    </div>
  );
}
