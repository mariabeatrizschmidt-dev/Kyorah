export default function AppLoading() {
  return (
    <section aria-busy="true" aria-label="Carregando seção" className="mx-auto w-full max-w-5xl">
      <div className="h-3 w-28 rounded bg-white/[0.07]" />
      <div className="mt-4 h-9 w-64 max-w-full rounded-lg bg-white/[0.07]" />
      <div className="mt-4 h-4 w-[min(28rem,90%)] rounded bg-white/[0.045]" />
      <div className="mt-10 space-y-3">
        <div className="h-16 rounded-2xl border border-white/[0.06] bg-white/[0.02]" />
        <div className="h-16 rounded-2xl border border-white/[0.06] bg-white/[0.02]" />
      </div>
    </section>
  );
}
