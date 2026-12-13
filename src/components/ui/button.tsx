import * as React from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'default' | 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  default:
    'bg-[#1E3A8A] text-white hover:bg-[#174a3d] dark:bg-[#3B82F6] dark:text-[#0F241C] dark:hover:bg-[#25be3e]',
  primary:
    'bg-[#3B82F6] text-[#0F241C] font-semibold hover:bg-[#26bf3f]',
  secondary:
    'bg-[#DBEAFE] text-[#1E3A8A] hover:bg-[#d5f4da] dark:bg-[#1D352F] dark:text-[#E0F2FE] dark:hover:bg-[#25443c]',
  outline:
    'border border-[#D7E6DC] bg-white text-[#1B2B27] hover:bg-[#F3FBF4] dark:border-[#244139] dark:bg-[#132420] dark:text-[#E6F5EA] dark:hover:bg-[#1A312B]',
  ghost:
    'bg-transparent text-[#1B2B27] hover:bg-[#DBEAFE]/70 dark:text-[#E6F5EA] dark:hover:bg-[#1D352F]',
  danger:
    'bg-[#E5484D] text-white hover:bg-[#cc3b40]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs rounded-xl',
  md: 'h-9 px-4 text-sm rounded-xl',
  lg: 'h-11 px-5 text-sm rounded-2xl',
  icon: 'h-9 w-9 rounded-full',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
