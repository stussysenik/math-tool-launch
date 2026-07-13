import type { Metadata } from "next";
import { KatexAssets } from "../../components/katex-assets";
import { WalkthroughIsland } from "../../components/walkthrough-island";

export const metadata: Metadata = {
  title: "Walkthrough — Verified Math Engine",
  description: "Paste a problem. Every step is CAS-checked before you see it.",
};

/**
 * RSC shell — static text server-rendered, one client island for the stream
 * (design D4). KaTeX fonts preloaded so the first rendered claim doesn't
 * flash (design D7).
 */
export default function WalkthroughPage() {
  return (
    <>
      <KatexAssets />
      <main className="mx-auto max-w-2xl px-6 py-16">
        <header className="mb-10">
          <h1 className="font-serif text-3xl tracking-tight text-zinc-900">
            Watch every step get checked.
          </h1>
          <p className="mt-2 text-zinc-600">
            Steps stream in only after a computer algebra system confirms them. The certificate slot
            flips to ✓✓ when a Lean proof lands.
          </p>
        </header>
        <WalkthroughIsland />
      </main>
    </>
  );
}
