export function DesignFocusNextCall({ title, detail }: { title: string; detail: string }) {
  return (
    <section className="flex h-[8.5rem] w-full flex-col justify-center gap-2 bg-app-panel px-5 py-4">
      <p className="text-base font-semibold text-zinc-400">Focus for the next call</p>
      <p className="line-clamp-2 min-h-[2.75rem] text-lg font-semibold text-white">{title}</p>
      <p className="line-clamp-2 min-h-[2.75rem] text-base text-zinc-300">{detail}</p>
    </section>
  );
}
