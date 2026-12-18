"use client";
export default function WhatsAppShare({ title }: { title: string }) {
  function share(){ const score=new URLSearchParams(window.location.search).get("score"); const message=score?`I scored ${score} runs in ${title}! Can you beat me? Play free here: ${window.location.href.split("?")[0]}`:`I challenge you to play ${title}! Play free here: ${window.location.href}`; window.open(`https://whatsapp.com/share?text=${encodeURIComponent(message)}`,"_blank"); }
  return <button onClick={share} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-5 py-4 text-base font-black text-white shadow-[0_8px_0_#149447] transition-transform active:translate-y-1 active:shadow-none">Challenge Friends on WhatsApp <span className="text-xl">↗</span></button>;
}
