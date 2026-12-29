import { ABOUT_PARAGRAPHS } from "@shared/publicPages";
import PublicFooter from "../components/PublicFooter";

export default function About() {
  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-3xl mx-auto px-6 py-12">
        <div className="mb-10 border-b pb-6">
          <a href="/" className="text-sm font-semibold uppercase tracking-widest text-[#1F7B47]">Alta Mortgage Group</a>
          <h1 className="text-3xl font-bold text-gray-900 mt-1">About Alta Mortgage Group</h1>
        </div>
        <div className="text-gray-700 space-y-4 leading-relaxed">
          {ABOUT_PARAGRAPHS.map((text) => <p key={text}>{text}</p>)}
        </div>
        <div className="mt-12 pt-6 border-t"><PublicFooter /></div>
      </div>
    </div>
  );
}
