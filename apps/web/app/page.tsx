export default function Home() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-6 py-24">
      <h1 className="text-4xl font-semibold tracking-tight">It doesn&apos;t guess.</h1>
      <p className="text-lg text-zinc-600">
        A math engine where every step is machine-checked before you see it — and honest
        about what it can&apos;t verify yet.
      </p>
      <div className="flex gap-2">
        <span className="badge-lean">✓✓ Lean-certified</span>
        <span className="badge-cas">✓ CAS-verified</span>
        <span className="badge-pending">◌ certificate pending</span>
      </div>
      <p className="text-sm text-zinc-400">
        Phase 1 under construction. Progress bar: the eval corpus, not this page.
      </p>
    </main>
  );
}
