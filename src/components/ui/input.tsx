import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'flex h-9 w-full rounded-xl border border-[#DCEAE0] bg-white px-3 py-1.5 text-sm text-[#1B2B27] placeholder:text-[#8A9A95] focus:outline-none focus:ring-2 focus:ring-[#3B82F6] dark:border-[#244139] dark:bg-[#0F1E1A] dark:text-[#E6F5EA] dark:placeholder:text-[#7A948C]',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';
