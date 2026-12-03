'use client';

import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

export interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const toneStyles: Record<ToastTone, { border: string; icon: React.ReactNode }> = {
  success: {
    border: 'border-[#10B981]/40',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />,
  },
  error: {
    border: 'border-red-500/40',
    icon: <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />,
  },
  info: {
    border: 'border-[#3B82F6]/40',
    icon: <Info className="h-4 w-4 shrink-0 text-[#3B82F6]" />,
  },
};

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2"
    >
      {toasts.map((toast) => {
        const style = toneStyles[toast.tone];
        return (
          <div
            key={toast.id}
            className={[
              'pointer-events-auto flex items-center gap-2.5 rounded-lg border bg-[#12151C]/95 px-3.5 py-2.5 text-xs text-[#F3F4F6] shadow-xl shadow-black/50 backdrop-blur-md',
              style.border,
            ].join(' ')}
          >
            {style.icon}
            <span className="max-w-xs leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="ml-1 rounded p-0.5 text-[#6B7280] transition-colors hover:bg-[#1F2430] hover:text-[#F3F4F6] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
