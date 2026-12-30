import { cn } from "@/lib/utils";

/** Abby's portrait. Her name is always written beside it, so it is decoration to a screen reader. */
export function AbbyAvatar({ size = 28, className }: { size?: number; className?: string }) {
  return <img src="/images/abby.webp" alt="" width={size} height={size} className={cn("abby-avatar", className)} />;
}
