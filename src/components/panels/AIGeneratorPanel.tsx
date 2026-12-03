'use client';

import React, { useState } from 'react';
import { AlertCircle, Clock, CornerDownLeft, Sparkles, Wand2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import type { PromptHistoryItem } from '@/hooks/useSchemaStore';

export interface AIGeneratorPanelProps {
  isOpen: boolean;
  isGenerating: boolean;
  errorMessage: string | null;
  tableCount: number;
  promptHistory: PromptHistoryItem[];
  onClose: () => void;
  onClearError: () => void;
  onGenerate: (prompt: string) => Promise<void>;
}

const EXAMPLE_PROMPTS = [
  {
    label: 'E-Commerce Core',
    prompt: 'Buatkan skema e-commerce dengan tabel users, products, orders, dan order_items',
  },
  {
    label: 'SaaS Multi-Tenant',
    prompt: 'Design a multi-tenant SaaS database with organizations, users, subscriptions, and api_keys',
  },
  {
    label: 'Blog & CMS (N:M)',
    prompt: 'Create a blog CMS schema with authors, posts, tags, and post_tags',
  },
  {
    label: '+ Add Audit Logs',
    prompt: 'Add an audit_logs table linked to the existing schema',
  },
];

export function AIGeneratorPanel({
  isOpen,
  isGenerating,
  errorMessage,
  tableCount,
  promptHistory,
  onClose,
  onClearError,
  onGenerate,
}: AIGeneratorPanelProps) {
  const [prompt, setPrompt] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed || isGenerating) return;
    await onGenerate(trimmed);
  };

  return (
    <aside
      aria-label="AI Schema Generator"
      className="z-20 flex h-full w-[320px] shrink-0 flex-col border-r border-[#262B36] bg-[#12151C] pt-16"
    >
      {/* Panel Header */}
      <div className="flex items-center justify-between border-b border-[#262B36] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 text-[#8B5CF6]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <h2 className="text-[14px] font-semibold tracking-tight text-[#F3F4F6]">
            AI Schema Generator
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI panel"
          className="rounded-md p-1 text-[#9CA3AF] transition-colors hover:bg-[#1F2430] hover:text-[#F3F4F6] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Prompt Form */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 border-b border-[#262B36] p-4">
        <div className="flex items-center justify-between">
          <label
            htmlFor="ai-schema-prompt"
            className="text-xs font-medium text-[#9CA3AF]"
          >
            Describe your database schema
          </label>
          <Badge variant="ai">
            {tableCount > 0 ? 'Iterative' : 'New Schema'}
          </Badge>
        </div>

        <textarea
          id="ai-schema-prompt"
          rows={4}
          value={prompt}
          disabled={isGenerating}
          onChange={(e) => {
            setPrompt(e.target.value);
            if (errorMessage) onClearError();
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              void handleSubmit();
            }
          }}
          placeholder="e.g. Buatkan skema e-commerce dengan tabel users, products, orders, dan order_items..."
          className="w-full resize-none rounded-md border border-[#262B36] bg-[#0B0D11] px-3 py-2.5 text-xs leading-relaxed text-[#F3F4F6] placeholder-[#6B7280] transition-colors focus:border-[#8B5CF6] focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]/40 disabled:opacity-60"
        />

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-500/35 bg-red-500/10 px-2.5 py-2 text-[11px] leading-snug text-red-300"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
            <span className="flex-1">{errorMessage}</span>
            <button
              type="button"
              onClick={onClearError}
              aria-label="Dismiss error"
              className="rounded p-0.5 text-red-300/80 hover:bg-red-500/20 hover:text-red-200 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] text-[#6B7280]">
            <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
            Ctrl + Enter
          </span>
          <Button
            type="submit"
            variant="ai"
            size="md"
            isLoading={isGenerating}
            disabled={!prompt.trim() || isGenerating}
            className="px-3.5"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>{isGenerating ? 'Generating...' : 'Generate Schema'}</span>
          </Button>
        </div>
      </form>

      {/* Quick Presets */}
      <div className="border-b border-[#262B36] p-4">
        <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
          Quick Prompts
        </p>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLE_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={isGenerating}
              onClick={() => {
                setPrompt(item.prompt);
                if (errorMessage) onClearError();
              }}
              className="rounded-md border border-[#262B36] bg-[#181C25] px-2.5 py-1 text-[11px] font-medium text-[#9CA3AF] transition-colors hover:border-[#8B5CF6]/50 hover:bg-[#1F2430] hover:text-[#F3F4F6] disabled:opacity-50 cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Prompt History */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#6B7280]">
            <Clock className="h-3 w-3" aria-hidden="true" />
            Recent Prompts
          </p>
          {promptHistory.length > 0 && (
            <span className="font-mono text-[10px] text-[#6B7280]">
              {promptHistory.length}
            </span>
          )}
        </div>

        {promptHistory.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#262B36] bg-[#0B0D11]/60 p-4 text-center">
            <p className="text-xs text-[#6B7280]">
              Generated prompts will appear here so you can iterate quickly.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {promptHistory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPrompt(item.prompt)}
                className="group flex flex-col gap-1.5 rounded-lg border border-[#262B36] bg-[#181C25] p-2.5 text-left transition-colors hover:border-[#8B5CF6]/50 hover:bg-[#1F2430] cursor-pointer"
              >
                <p className="line-clamp-2 text-xs leading-snug text-[#F3F4F6]">
                  {item.prompt}
                </p>
                <div className="flex items-center justify-between text-[10px] text-[#6B7280]">
                  <span className="font-mono">{item.tableCount} tables</span>
                  <span className="text-[#10B981]">Gemini AI</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
