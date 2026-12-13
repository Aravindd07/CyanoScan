import { cn } from '@/lib/utils';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-2xl bg-[#E3F1E5] dark:bg-[#1C332D]',
        className,
      )}
    />
  );
}
