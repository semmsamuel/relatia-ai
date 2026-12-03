import React from 'react';

export type ButtonVariant = 'primary' | 'ai' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[#3B82F6] text-[#F3F4F6] hover:bg-[#2563EB] active:bg-[#1D4ED8] border border-transparent shadow-sm shadow-blue-500/20',
  ai:
    'bg-[#8B5CF6] text-[#F3F4F6] hover:bg-[#7C3AED] active:bg-[#6D28D9] border border-transparent shadow-sm shadow-violet-500/25',
  secondary:
    'bg-[#181C25] text-[#F3F4F6] hover:bg-[#1F2430] active:bg-[#262B36] border border-[#262B36]',
  ghost:
    'bg-transparent text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#1F2430] border border-transparent',
  danger:
    'bg-red-500/10 text-red-400 hover:bg-red-500/20 hover:text-red-300 border border-red-500/25',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-xs gap-1.5',
  md: 'h-8 px-3 text-xs font-medium gap-1.5',
  icon: 'h-8 w-8 p-0 justify-center',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = '', variant = 'secondary', size = 'md', isLoading = false, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={[
          'inline-flex items-center rounded-md font-medium transition-colors duration-150 select-none cursor-pointer',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-1 focus-visible:ring-offset-[#0B0D11]',
          'disabled:opacity-50 disabled:pointer-events-none',
          variantStyles[variant],
          sizeStyles[size],
          className,
        ].join(' ')}
        {...props}
      >
        {isLoading && (
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
