import React from 'react';

export type BadgeVariant = 'pk' | 'fk' | 'unique' | 'notnull' | 'ai' | 'primary' | 'neutral';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const badgeStyles: Record<BadgeVariant, string> = {
  pk: 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30',
  fk: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30',
  unique: 'bg-[#3B82F6]/15 text-[#60A5FA] border-[#3B82F6]/30',
  notnull: 'bg-[#262B36] text-[#9CA3AF] border-[#323846]',
  ai: 'bg-[#8B5CF6]/15 text-[#A78BFA] border-[#8B5CF6]/30',
  primary: 'bg-[#3B82F6]/15 text-[#3B82F6] border-[#3B82F6]/30',
  neutral: 'bg-[#1F2430] text-[#9CA3AF] border-[#262B36]',
};

export function Badge({ variant = 'neutral', className = '', children, ...props }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none tracking-tight whitespace-nowrap',
        badgeStyles[variant],
        className,
      ].join(' ')}
      {...props}
    >
      {children}
    </span>
  );
}
