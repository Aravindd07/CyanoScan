import * as React from 'react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'green' | 'teal' | 'warning' | 'danger' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  green: 'bg-[#DBEAFE] text-[#1E3A8A] dark:bg-[#193B2C] dark:text-[#93C5FD]',
  teal: 'bg-[#1E3A8A] text-white dark:bg-[#226D5B] dark:text-[#E6F5EA]',
  warning: 'bg-[#FEF6E2] text-[#9A6708] dark:bg-[#3A2E14] dark:text-[#F8CC6B]',
  danger: 'bg-[#FDECEC] text-[#B42328] dark:bg-[#3E1B1D] dark:text-[#FF8C90]',
  neutral: 'bg-[#EEF2F0] text-[#53645E] dark:bg-[#20332D] dark:text-[#A9BCB5]',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ className, tone = 'green', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-tight',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
