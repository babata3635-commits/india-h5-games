"use client";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { LEGAL_DRAFT, LEGAL_VALUES, fillLegal } from "@/data/legal/config";
import type { LegalBlock, LegalDoc } from "@/data/legal/types";

// **加粗** → <strong>；其余原样输出（文案里没有 HTML）
function rich(text: string): ReactNode {
  const parts = fillLegal(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i} className="font-extrabold text-white">{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === "string") return <p className="mt-3">{rich(block)}</p>;
  return (
    <ul className="mt-3 list-disc space-y-2 pl-5 marker:text-[#ff8a1f]">
      {block.ul.map((li, i) => <li key={i}>{rich(li)}</li>)}
    </ul>
  );
}

/** 条款和隐私只有英文、印地语两份；Hinglish 显示英文版 */
export default function LegalPage({ docs, kind }: { docs: Record<"en" | "hi", LegalDoc>; kind: "terms" | "privacy" }) {
  const { t, lang } = useI18n();
  const doc = lang === "hi" ? docs.hi : docs.en;
  const other = kind === "terms" ? { href: "/privacy", label: t("privacyPolicy") } : { href: "/terms", label: t("termsOfService") };

  return (
    <main className="mx-auto max-w-3xl px-4 pb-16 pt-6 sm:px-6" data-legal={kind}>
      <Link href="/" className="text-xs font-bold text-[#a8b5d6] hover:text-white">‹ {t("legalBack")}</Link>
      <h1 className="mt-3 text-2xl font-black text-white sm:text-3xl">{doc.title}</h1>
      <p className="mt-1 text-xs text-[#8a9bc4]">{t("legalUpdated")}: {LEGAL_VALUES.UPDATED}</p>
      {LEGAL_DRAFT && <p role="note" className="mt-4 rounded-xl border border-[#ffc93c]/40 bg-[#ffc93c]/10 px-4 py-3 text-xs font-bold text-[#ffc93c]">{t("legalDraft")}</p>}
      <p className="mt-4 text-sm leading-relaxed text-[#d5def2]">{doc.intro}</p>

      <nav aria-label={t("legalContents")} className="mt-6 rounded-2xl border border-[#2f2644] bg-[#14234a] p-4">
        <div className="text-[11px] font-black uppercase tracking-widest text-[#8a9bc4]">{t("legalContents")}</div>
        <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
          {doc.sections.map((s) => <li key={s.id}><a href={`#${s.id}`} className="text-[#d5def2] hover:text-[#ffc93c]">{s.title}</a></li>)}
        </ol>
      </nav>

      <div className="mt-4 text-sm leading-relaxed text-[#c9bfdc]">
        {doc.sections.map((s) => (
          <section key={s.id} id={s.id} className="scroll-mt-20 pt-6">
            <h2 className="text-lg font-black text-white">{s.title}</h2>
            {s.body.map((b, i) => <Block key={i} block={b} />)}
          </section>
        ))}
      </div>

      <div className="mt-10 border-t border-[#253a68] pt-4 text-sm">
        <Link href={other.href} className="font-bold text-[#ffc93c] hover:underline">{other.label} ›</Link>
      </div>
    </main>
  );
}
