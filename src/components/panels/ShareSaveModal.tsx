'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  FolderOpen,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Save,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import type { ProjectSummary } from '@/types/schema';

export interface ShareSaveModalProps {
  isOpen: boolean;
  projectTitle: string;
  projectSlug: string | null;
  isPublic: boolean;
  canEdit: boolean;
  hasEditToken: boolean;
  isSaving: boolean;
  isLoadingProjects: boolean;
  requiresAuthForList: boolean;
  errorMessage: string | null;
  savedProjects: ProjectSummary[];
  onClose: () => void;
  onSaveProject: (payload: {
    title: string;
    isPublic: boolean;
    forceCreate?: boolean;
  }) => Promise<void>;
  onLoadProject: (slug: string) => Promise<void>;
  onDeleteProject: (slug: string) => Promise<void>;
}

export function ShareSaveModal({
  isOpen,
  projectTitle,
  projectSlug,
  isPublic,
  canEdit,
  hasEditToken,
  isSaving,
  isLoadingProjects,
  requiresAuthForList,
  errorMessage,
  savedProjects,
  onClose,
  onSaveProject,
  onLoadProject,
  onDeleteProject,
}: ShareSaveModalProps) {
  const [title, setTitle] = useState(projectTitle);
  const [publicFlag, setPublicFlag] = useState(isPublic);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(projectTitle);
    setPublicFlag(isPublic);
  }, [isOpen, projectTitle, isPublic]);

  const shareUrl =
    projectSlug && typeof window !== 'undefined'
      ? `${window.location.origin}/p/${projectSlug}`
      : projectSlug
        ? `/p/${projectSlug}`
        : null;

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const isUpdateMode = Boolean(projectSlug) && canEdit;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Save & Share Workspace"
      subtitle="Persist your ERD schema to PostgreSQL and manage shareable links."
      maxWidthClassName="max-w-lg"
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onClose}>
            Close
          </Button>
          {projectSlug && !canEdit ? (
            <Button
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={!title.trim() || isSaving}
              onClick={() =>
                void onSaveProject({
                  title: title.trim(),
                  isPublic: publicFlag,
                  forceCreate: true,
                })
              }
            >
              <Save className="h-3.5 w-3.5" />
              Save as New Copy
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={!title.trim() || isSaving}
              onClick={() =>
                void onSaveProject({
                  title: title.trim(),
                  isPublic: publicFlag,
                })
              }
            >
              <Save className="h-3.5 w-3.5" />
              {isUpdateMode ? 'Update Project' : 'Save Project'}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {projectSlug && !canEdit && (
          <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-3 py-2.5 text-xs text-[#F59E0B]">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              You are viewing a read-only shared schema. Click{' '}
              <strong>Save as New Copy</strong> to create an editable workspace under your own edit token.
            </span>
          </div>
        )}

        {/* Project Title */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="share-project-title"
              className="text-xs font-medium text-[#9CA3AF]"
            >
              Project Title
            </label>
            {hasEditToken && (
              <Badge variant="fk" title="Protected by HMAC edit token">
                <KeyRound className="h-2.5 w-2.5" />
                Edit Token Active
              </Badge>
            )}
          </div>
          <input
            id="share-project-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Untitled Schema"
            className="w-full rounded-md border border-[#262B36] bg-[#0B0D11] px-3 py-2 text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>

        {/* Public Visibility Toggle */}
        <div className="flex items-center justify-between rounded-lg border border-[#262B36] bg-[#12151C] px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            {publicFlag ? (
              <Globe className="h-4 w-4 text-[#10B981]" />
            ) : (
              <Lock className="h-4 w-4 text-[#9CA3AF]" />
            )}
            <div>
              <p className="text-xs font-medium text-[#F3F4F6]">
                {publicFlag ? 'Public Read-Only Link' : 'Private Workspace'}
              </p>
              <p className="text-[11px] text-[#6B7280]">
                {publicFlag
                  ? 'Anyone with the slug URL can view; only holders of the edit token can modify.'
                  : 'Only accessible by you via your signed session or edit token.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={publicFlag}
            onClick={() => setPublicFlag((v) => !v)}
            className={[
              'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer',
              publicFlag
                ? 'border-[#10B981]/50 bg-[#10B981]'
                : 'border-[#262B36] bg-[#1F2430]',
            ].join(' ')}
          >
            <span
              className={[
                'inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform',
                publicFlag ? 'translate-x-4' : 'translate-x-0.5',
              ].join(' ')}
            />
          </button>
        </div>

        {/* Shareable Link Box */}
        {shareUrl && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-[#9CA3AF]">Shareable URL</span>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label="Shareable URL"
                className="flex-1 rounded-md border border-[#262B36] bg-[#0B0D11] px-3 py-1.5 font-mono text-[11px] text-[#60A5FA] focus:outline-none"
              />
              <Button variant="secondary" size="sm" onClick={handleCopyLink}>
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#10B981]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Saved Projects List */}
        <div className="flex flex-col gap-2 border-t border-[#262B36] pt-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9CA3AF]">
              <FolderOpen className="h-3.5 w-3.5" />
              Your Cloud Projects
            </span>
            {!requiresAuthForList && (
              <Badge variant="neutral">{savedProjects.length}</Badge>
            )}
          </div>

          {isLoadingProjects ? (
            <div className="flex items-center justify-center gap-2 rounded-lg border border-[#262B36] bg-[#0B0D11]/60 py-4 text-xs text-[#9CA3AF]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B82F6]" />
              Loading projects...
            </div>
          ) : requiresAuthForList ? (
            <p className="rounded-lg border border-dashed border-[#262B36] bg-[#0B0D11]/60 px-3 py-3 text-center text-xs leading-relaxed text-[#9CA3AF]">
              Working in anonymous mode. Sign in to view your synced project library, or click{' '}
              <span className="text-[#F3F4F6]">Save Project</span> to persist this schema with a secure edit token.
            </p>
          ) : savedProjects.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#262B36] bg-[#0B0D11]/60 px-3 py-3 text-center text-xs text-[#6B7280]">
              No saved projects yet. Click &ldquo;Save Project&rdquo; to create your first snapshot.
            </p>
          ) : (
            <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto pr-1">
              {savedProjects.map((proj) => (
                <div
                  key={proj.slug}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#262B36] bg-[#12151C] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[#F3F4F6]">
                      {proj.title}
                    </p>
                    <p className="truncate font-mono text-[10px] text-[#6B7280]">
                      /p/{proj.slug}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void onLoadProject(proj.slug)}
                    >
                      <ExternalLink className="h-3 w-3" />
                      Open
                    </Button>
                    <button
                      type="button"
                      onClick={() => void onDeleteProject(proj.slug)}
                      aria-label={`Delete ${proj.title}`}
                      className="rounded p-1 text-[#6B7280] transition-colors hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
