import { Mark } from './Icons';

export default function LegalPage({ title, updated, children }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="material sticky top-0 z-10 shadow-[0_0.5px_0_rgb(0_0_0/0.12)]">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2.5 px-5">
          <a href="/" className="flex items-center gap-2.5"><Mark size={26} /><span className="text-[15px] font-semibold">Visual Data</span></a>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-12">
        <article className="rounded-[20px] bg-surface p-8 shadow-[var(--shadow-sm),0_0_0_0.5px_rgb(0_0_0/0.05)] sm:p-10">
          <h1 className="text-[32px] font-bold tracking-[-0.03em]">{title}</h1>
          <p className="mt-1 text-[13.5px] text-fg-2">Last updated {updated}</p>
          <div className="mt-8 space-y-5 text-[15.5px] leading-relaxed [&_h2]:mt-8 [&_h2]:text-[17px] [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-[#3a3a3c] [&_ul]:space-y-1.5 [&_ul]:text-[#3a3a3c]">
            {children}
          </div>
        </article>
      </main>
    </div>
  );
}
