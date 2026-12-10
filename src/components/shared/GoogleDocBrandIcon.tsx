import { cn } from "@/lib/utils";

/** Google Docs product mark: blue page, folded corner, text lines. */
export function GoogleDocBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      className={cn("h-4 w-4 shrink-0", className)}
      viewBox="0 0 24 24"
      aria-hidden
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        fill="#4285F4"
        d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"
      />
      <path fill="#A8C7FA" d="M14 2v6h6" />
      <path fill="#fff" d="M8 12.2h8v1.3H8zm0 2.7h8v1.3H8zm0 2.7h5.2v1.3H8z" />
    </svg>
  );
}
