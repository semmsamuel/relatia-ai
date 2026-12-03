'use client';

import React from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Database,
  Download,
  LayoutGrid,
  Loader2,
  Lock,
  Plus,
  Redo2,
  Share2,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { SaveStatus } from '@/hooks/useSchemaStore';

export interface ToolbarProps {
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  saveStatus: SaveStatus;
  lastSavedAt: string | null;
  canEdit: boolean;
  isAiPanelOpen: boolean;
  isSqlPanelOpen: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onToggleAiPanel: () => void;
  onToggleSqlPanel: () => void;
  onAddTable: () => void;
  onAutoLayout: () => void;
  onOpenImportSql: () => void;
  onOpenShareSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

function SaveStatusPill({
  status,
  lastSavedAt,
  canEdit,
}: {
  status: SaveStatus;
  lastSavedAt: string | null;
  canEdit: boolean;
}) {
  if (!canEdit) {
    return (
      <span
        title="Viewing shared project in read-only mode. Use Share / Save to fork your own copy."
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#F59E0B]"
      >
        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
        Read-only
      </span>
    );
  }

  if (status === 'saving') {
    return (
      <span
        role="status"
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#60A5FA]"
      >
        <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
        Saving
      </span>
    );
  }

  if (status === 'saved') {
    const timeLabel = lastSavedAt
      ? `Saved at ${new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : 'Saved to PostgreSQL';
    return (
      <span
        role="status"
        title={timeLabel}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#10B981]/30 bg-[#10B981]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#10B981]"
      >
        <Check className="h-2.5 w-2.5" aria-hidden="true" />
        Saved
      </span>
    );
  }

  if (status === 'error') {
    return (
      <span
        role="status"
        title="Last save attempt failed. Click Share / Save to retry."
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-500/35 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-medium text-red-400"
      >
        <AlertCircle className="h-2.5 w-2.5" aria-hidden="true" />
        Error
      </span>
    );
  }

  if (status === 'unsaved') {
    return (
      <span
        role="status"
        title="Unsaved local changes"
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#262B36] bg-[#181C25] px-1.5 py-0.5 text-[10px] font-medium text-[#9CA3AF]"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
        Unsaved
      </span>
    );
  }

  return null;
}

export function Toolbar({
  projectTitle,
  onProjectTitleChange,
  saveStatus,
  lastSavedAt,
  canEdit,
  isAiPanelOpen,
  isSqlPanelOpen,
  canUndo,
  canRedo,
  onToggleAiPanel,
  onToggleSqlPanel,
  onAddTable,
  onAutoLayout,
  onOpenImportSql,
  onOpenShareSave,
  onUndo,
  onRedo,
}: ToolbarProps) {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-3 z-30 flex items-center justify-center px-4">
      <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-xl border border-[#262B36] bg-[#12151C]/95 px-2.5 py-1.5 shadow-2xl shadow-black/60 backdrop-blur-md">
        {/* Brand, Project Title & Save Status Indicator */}
        <div className="flex items-center gap-2 pr-1">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#3B82F6]/30 bg-[#3B82F6]/15 text-[#3B82F6]">
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => onProjectTitleChange(e.target.value)}
              aria-label="Project title"
              className="w-32 rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs font-semibold tracking-tight text-[#F3F4F6] transition-colors hover:border-[#262B36] hover:bg-[#181C25] focus:border-[#3B82F6] focus:bg-[#181C25] focus:outline-none sm:w-40"
            />
            <SaveStatusPill
              status={saveStatus}
              lastSavedAt={lastSavedAt}
              canEdit={canEdit}
            />
          </div>
        </div>

        <div className="h-5 w-px shrink-0 bg-[#262B36]" aria-hidden="true" />

        {/* AI Sidebar Toggle */}
        <Button
          variant={isAiPanelOpen ? 'ai' : 'ghost'}
          size="sm"
          onClick={onToggleAiPanel}
          title="Toggle AI Schema Generator"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">AI</span>
        </Button>

        {/* Undo / Redo */}
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="h-7 w-7"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Shift+Z)"
            className="h-7 w-7"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="h-5 w-px shrink-0 bg-[#262B36]" aria-hidden="true" />

        {/* Core Actions per Design.md */}
        <Button variant="secondary" size="sm" onClick={onAddTable} title="Add a new table">
          <Plus className="h-3.5 w-3.5 text-[#3B82F6]" />
          <span>Add Table</span>
        </Button>

        <Button variant="secondary" size="sm" onClick={onAutoLayout} title="Auto-arrange tables with Dagre">
          <LayoutGrid className="h-3.5 w-3.5 text-[#10B981]" />
          <span className="hidden md:inline">Auto Layout</span>
        </Button>

        <Button variant="secondary" size="sm" onClick={onOpenImportSql} title="Import PostgreSQL DDL">
          <Upload className="h-3.5 w-3.5 text-[#9CA3AF]" />
          <span className="hidden md:inline">Import SQL</span>
        </Button>

        <Button
          variant={isSqlPanelOpen ? 'primary' : 'secondary'}
          size="sm"
          onClick={onToggleSqlPanel}
          title="Toggle PostgreSQL DDL Preview & Export"
        >
          {isSqlPanelOpen ? (
            <Code2 className="h-3.5 w-3.5" />
          ) : (
            <Download className="h-3.5 w-3.5 text-[#9CA3AF]" />
          )}
          <span className="hidden sm:inline">Export SQL</span>
        </Button>

        <Button variant="primary" size="sm" onClick={onOpenShareSave} title="Save & Share project">
          <Share2 className="h-3.5 w-3.5" />
          <span>Share / Save</span>
        </Button>
      </div>
    </header>
  );
}
