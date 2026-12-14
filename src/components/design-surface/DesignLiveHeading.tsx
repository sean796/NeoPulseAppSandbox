export function DesignLiveHeading({ text, subtitle }: { text: string; subtitle?: string }) {
  return (
    <div className="flex h-[4.25rem] w-full flex-col justify-center">
      <h2 className="truncate text-xl font-bold tracking-tight text-white">{text}</h2>
      <p className="h-6 truncate text-base text-zinc-400">{subtitle ?? ""}</p>
    </div>
  );
}
