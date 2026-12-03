'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { useSchemaStore } from '@/hooks/useSchemaStore';
import { useAutoLayout } from '@/hooks/useAutoLayout';
import { useSqlGenerator } from '@/hooks/useSqlGenerator';
import { ApiClientError, useApiClient } from '@/hooks/useApiClient';
import { FlowCanvas } from '@/components/canvas/FlowCanvas';
import { Toolbar } from '@/components/panels/Toolbar';
import { AIGeneratorPanel } from '@/components/panels/AIGeneratorPanel';
import { SQLPreviewPanel } from '@/components/panels/SQLPreviewPanel';
import { TableEditorModal } from '@/components/panels/TableEditorModal';
import { ImportSQLModal } from '@/components/panels/ImportSQLModal';
import { ShareSaveModal } from '@/components/panels/ShareSaveModal';
import { ToastContainer, type ToastItem, type ToastTone } from '@/components/ui/Toast';
import type { ProjectSummary, SchemaGraph, TableNode } from '@/types/schema';

export interface StudioWorkspaceProps {
  initialSlug?: string;
}

function getFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function StudioWorkspaceInner({ initialSlug }: StudioWorkspaceProps) {
  const store = useSchemaStore();
  const { applyLayout } = useAutoLayout();
  const { sql } = useSqlGenerator(store.schema);
  const api = useApiClient();

  const [isAiPanelOpen, setIsAiPanelOpen] = useState(true);
  const [isSqlPanelOpen, setIsSqlPanelOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [editingTableId, setEditingTableId] = useState<string | null>(null);
  const [isCreatingTable, setIsCreatingTable] = useState(false);
  const [fitViewTrigger, setFitViewTrigger] = useState(0);

  const [savedProjects, setSavedProjects] = useState<ProjectSummary[]>([]);
  const [requiresAuthForList, setRequiresAuthForList] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [loadBannerError, setLoadBannerError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = `toast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load project by slug when opened via /p/[slug]
  useEffect(() => {
    if (!initialSlug) return;
    let active = true;
    setLoadBannerError(null);
    void (async () => {
      try {
        const result = await api.getProjectBySlug(initialSlug);
        if (!active) return;
        store.loadRemoteSchema({
          schema: result.project.schemaJson,
          title: result.project.title,
          slug: result.project.slug,
          isPublic: result.project.isPublic,
          canEdit: result.canEdit,
          updatedAt: result.project.updatedAt,
        });
        setFitViewTrigger((n) => n + 1);
        pushToast(
          result.canEdit
            ? `Loaded "${result.project.title}"`
            : `Loaded "${result.project.title}" (Read-only)`,
          'success'
        );
      } catch (err) {
        if (!active) return;
        const msg = getFriendlyError(err, `Failed to load project "${initialSlug}".`);
        setLoadBannerError(msg);
        pushToast(msg, 'error');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSlug]);

  // Refresh saved projects list when Share/Save modal opens
  useEffect(() => {
    if (!isShareOpen) return;
    let active = true;
    setShareError(null);
    void (async () => {
      try {
        const result = await api.listProjects();
        if (!active) return;
        setSavedProjects(result.projects);
        setRequiresAuthForList(result.requiresAuth);
      } catch (err) {
        if (!active) return;
        setShareError(getFriendlyError(err, 'Could not fetch saved projects.'));
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isShareOpen]);

  // Global keyboard shortcuts (Undo / Redo / Delete selected relation)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isInput) return;

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          store.redo();
        } else {
          store.undo();
        }
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        store.redo();
        return;
      }

      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        store.selectedRelationId
      ) {
        event.preventDefault();
        store.deleteRelation(store.selectedRelationId);
        pushToast('Relation removed', 'info');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [store, pushToast]);

  const editingTable = useMemo<TableNode | null>(() => {
    if (!editingTableId) return null;
    return store.schema.tables.find((t) => t.id === editingTableId) ?? null;
  }, [editingTableId, store.schema.tables]);

  const handleAutoLayout = useCallback(() => {
    const laidOut = applyLayout(store.schema, 'LR');
    store.replaceSchema(laidOut);
    setFitViewTrigger((n) => n + 1);
    pushToast('Applied Dagre auto-layout', 'success');
  }, [applyLayout, store, pushToast]);

  const handleGenerateAiSchema = useCallback(
    async (prompt: string) => {
      setAiError(null);
      try {
        const generated = await api.generateSchema(prompt, store.schema);
        const laidOut = applyLayout(generated, 'LR');
        store.replaceSchema(laidOut);
        store.addPromptHistory({
          prompt,
          tableCount: laidOut.tables.length,
        });
        setFitViewTrigger((n) => n + 1);
        pushToast(`Generated ${laidOut.tables.length} tables with Gemini AI`, 'success');
      } catch (err) {
        const msg = getFriendlyError(err, 'Failed to generate schema.');
        setAiError(msg);
        pushToast(msg, 'error');
      }
    },
    [api, applyLayout, store, pushToast]
  );

  const handleSaveTableModal = useCallback(
    (savedTable: TableNode) => {
      if (editingTableId) {
        store.updateTable(editingTableId, () => savedTable);
        pushToast(`Updated table "${savedTable.name}"`, 'success');
      } else {
        store.addTable(savedTable);
        pushToast(`Added table "${savedTable.name}"`, 'success');
      }
      setEditingTableId(null);
      setIsCreatingTable(false);
    },
    [editingTableId, store, pushToast]
  );

  const handleImportSql = useCallback(
    (imported: SchemaGraph, mode: 'replace' | 'merge') => {
      const merged: SchemaGraph =
        mode === 'replace'
          ? imported
          : {
              tables: [...store.schema.tables, ...imported.tables],
              relations: [...store.schema.relations, ...imported.relations],
            };
      const laidOut = applyLayout(merged, 'LR');
      store.replaceSchema(laidOut);
      setFitViewTrigger((n) => n + 1);
      pushToast(
        `Imported ${imported.tables.length} table${imported.tables.length === 1 ? '' : 's'} from PostgreSQL DDL`,
        'success'
      );
    },
    [applyLayout, store, pushToast]
  );

  const handleSaveProject = useCallback(
    async ({
      title,
      isPublic,
      forceCreate,
    }: {
      title: string;
      isPublic: boolean;
      forceCreate?: boolean;
    }) => {
      setShareError(null);
      store.setSaveStatus('saving');
      try {
        const res = await api.saveProject({
          slug: store.projectSlug,
          title,
          isPublic,
          schemaJson: store.schema,
          forceCreate,
        });
        store.markSaved({
          title: res.project.title,
          slug: res.project.slug,
          isPublic: res.project.isPublic,
          canEdit: true,
        });

        try {
          const listRes = await api.listProjects();
          setSavedProjects(listRes.projects);
          setRequiresAuthForList(listRes.requiresAuth);
        } catch {
          // Non-fatal: save already succeeded
        }

        pushToast(`Saved "${res.project.title}" to PostgreSQL`, 'success');
      } catch (err) {
        store.setSaveStatus('error');
        const msg = getFriendlyError(err, 'Failed to save project.');
        setShareError(msg);
        pushToast(msg, 'error');
      }
    },
    [api, store, pushToast]
  );

  const handleLoadProject = useCallback(
    async (slug: string) => {
      setShareError(null);
      try {
        const res = await api.getProjectBySlug(slug);
        store.loadRemoteSchema({
          schema: res.project.schemaJson,
          title: res.project.title,
          slug: res.project.slug,
          isPublic: res.project.isPublic,
          canEdit: res.canEdit,
          updatedAt: res.project.updatedAt,
        });
        setIsShareOpen(false);
        setFitViewTrigger((n) => n + 1);
        pushToast(`Opened "${res.project.title}"`, 'success');
      } catch (err) {
        const msg = getFriendlyError(err, 'Project could not be loaded.');
        setShareError(msg);
        pushToast(msg, 'error');
      }
    },
    [api, store, pushToast]
  );

  const handleDeleteProject = useCallback(
    async (slug: string) => {
      setShareError(null);
      try {
        const ok = await api.deleteProject(slug);
        if (ok) {
          setSavedProjects((prev) => prev.filter((p) => p.slug !== slug));
          if (store.projectSlug === slug) {
            store.setProjectSlug(null);
            store.setCanEdit(true);
            store.setSaveStatus('unsaved');
          }
          pushToast('Project deleted from PostgreSQL', 'info');
        }
      } catch (err) {
        const msg = getFriendlyError(err, 'Failed to delete project.');
        setShareError(msg);
        pushToast(msg, 'error');
      }
    },
    [api, store, pushToast]
  );

  return (
    <div className="relative flex h-screen w-screen overflow-hidden bg-[#0B0D11] text-[#F3F4F6]">
      <Toolbar
        projectTitle={store.projectTitle}
        onProjectTitleChange={store.setProjectTitle}
        saveStatus={store.saveStatus}
        lastSavedAt={store.lastSavedAt}
        canEdit={store.canEdit}
        isAiPanelOpen={isAiPanelOpen}
        isSqlPanelOpen={isSqlPanelOpen}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        onToggleAiPanel={() => setIsAiPanelOpen((v) => !v)}
        onToggleSqlPanel={() => setIsSqlPanelOpen((v) => !v)}
        onAddTable={() => {
          setEditingTableId(null);
          setIsCreatingTable(true);
        }}
        onAutoLayout={handleAutoLayout}
        onOpenImportSql={() => setIsImportOpen(true)}
        onOpenShareSave={() => setIsShareOpen(true)}
        onUndo={store.undo}
        onRedo={store.redo}
      />

      <AIGeneratorPanel
        isOpen={isAiPanelOpen}
        isGenerating={api.isGenerating}
        errorMessage={aiError}
        tableCount={store.schema.tables.length}
        promptHistory={store.promptHistory}
        onClose={() => setIsAiPanelOpen(false)}
        onClearError={() => setAiError(null)}
        onGenerate={handleGenerateAiSchema}
      />

      <main className="relative flex-1 overflow-hidden">
        {loadBannerError && (
          <div
            role="alert"
            className="absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-red-500/40 bg-[#12151C]/95 px-3.5 py-2 text-xs text-red-300 shadow-xl backdrop-blur-md"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{loadBannerError}</span>
            <button
              type="button"
              onClick={() => setLoadBannerError(null)}
              aria-label="Dismiss project error"
              className="ml-1 rounded p-0.5 text-red-300/80 hover:bg-red-500/20 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {api.isLoadingProject && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0D11]/75 backdrop-blur-sm">
            <div className="flex items-center gap-2.5 rounded-xl border border-[#262B36] bg-[#12151C] px-4 py-3 text-xs font-medium text-[#F3F4F6] shadow-2xl">
              <Loader2 className="h-4 w-4 animate-spin text-[#3B82F6]" />
              <span>Loading schema from PostgreSQL...</span>
            </div>
          </div>
        )}

        <FlowCanvas
          schema={store.schema}
          selectedTableId={store.selectedTableId}
          selectedRelationId={store.selectedRelationId}
          fitViewTrigger={fitViewTrigger}
          onSelectTable={store.setSelectedTableId}
          onSelectRelation={store.setSelectedRelationId}
          onEditTable={(tableId) => {
            setIsCreatingTable(false);
            setEditingTableId(tableId);
          }}
          onDeleteTable={(tableId) => {
            const target = store.schema.tables.find((t) => t.id === tableId);
            store.deleteTable(tableId);
            if (target) pushToast(`Deleted table "${target.name}"`, 'info');
          }}
          onPositionsChange={store.updateTablePositions}
          onConnectColumns={(params) => {
            store.addRelation({ ...params, cardinality: '1:N' });
            pushToast('Created 1:N relation (click badge to change)', 'success');
          }}
          onCycleCardinality={(relationId, next) => {
            store.updateRelationCardinality(relationId, next);
          }}
          onDeleteRelation={(relationId) => {
            store.deleteRelation(relationId);
            pushToast('Relation removed', 'info');
          }}
        />
      </main>

      <SQLPreviewPanel
        isOpen={isSqlPanelOpen}
        sql={sql}
        projectTitle={store.projectTitle}
        tableCount={store.schema.tables.length}
        relationCount={store.schema.relations.length}
        onClose={() => setIsSqlPanelOpen(false)}
        onCopied={() => pushToast('PostgreSQL DDL copied to clipboard', 'success')}
        onDownloaded={() => pushToast('Downloaded .sql file', 'success')}
      />

      <TableEditorModal
        isOpen={isCreatingTable || Boolean(editingTableId)}
        table={editingTable}
        onClose={() => {
          setIsCreatingTable(false);
          setEditingTableId(null);
        }}
        onSave={handleSaveTableModal}
        onDelete={(tableId) => {
          store.deleteTable(tableId);
          pushToast('Table deleted', 'info');
        }}
      />

      <ImportSQLModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImportSql}
      />

      <ShareSaveModal
        isOpen={isShareOpen}
        projectTitle={store.projectTitle}
        projectSlug={store.projectSlug}
        isPublic={store.isPublic}
        canEdit={store.canEdit}
        hasEditToken={api.hasEditToken(store.projectSlug)}
        isSaving={api.isSaving}
        isLoadingProjects={api.isLoadingProjects}
        requiresAuthForList={requiresAuthForList}
        errorMessage={shareError}
        savedProjects={savedProjects}
        onClose={() => setIsShareOpen(false)}
        onSaveProject={handleSaveProject}
        onLoadProject={handleLoadProject}
        onDeleteProject={handleDeleteProject}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export function StudioWorkspace(props: StudioWorkspaceProps) {
  return (
    <ReactFlowProvider>
      <StudioWorkspaceInner {...props} />
    </ReactFlowProvider>
  );
}
