'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  Cardinality,
  ColumnDef,
  RelationEdge,
  SchemaGraph,
  TableNode,
} from '@/types/schema';

const LOCAL_WORKSPACE_KEY = 'relatia_workspace_v1';
const MAX_HISTORY = 30;

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'unsaved' | 'error';

export interface PromptHistoryItem {
  id: string;
  prompt: string;
  timestamp: string;
  tableCount: number;
}

export const INITIAL_STARTER_SCHEMA: SchemaGraph = {
  tables: [
    {
      id: 'tbl_users',
      name: 'users',
      position: { x: 80, y: 90 },
      columns: [
        {
          id: 'col_users_id',
          name: 'id',
          type: 'uuid',
          isPrimary: true,
          isNullable: false,
          isUnique: true,
          defaultValue: 'gen_random_uuid()',
        },
        {
          id: 'col_users_email',
          name: 'email',
          type: 'varchar(255)',
          isPrimary: false,
          isNullable: false,
          isUnique: true,
        },
        {
          id: 'col_users_name',
          name: 'name',
          type: 'varchar(255)',
          isPrimary: false,
          isNullable: true,
          isUnique: false,
        },
        {
          id: 'col_users_created_at',
          name: 'created_at',
          type: 'timestamptz',
          isPrimary: false,
          isNullable: false,
          isUnique: false,
          defaultValue: 'now()',
        },
      ],
    },
    {
      id: 'tbl_projects',
      name: 'projects',
      position: { x: 460, y: 70 },
      columns: [
        {
          id: 'col_projects_id',
          name: 'id',
          type: 'uuid',
          isPrimary: true,
          isNullable: false,
          isUnique: true,
          defaultValue: 'gen_random_uuid()',
        },
        {
          id: 'col_projects_user_id',
          name: 'user_id',
          type: 'uuid',
          isPrimary: false,
          isForeignKey: true,
          isNullable: true,
          isUnique: false,
        },
        {
          id: 'col_projects_title',
          name: 'title',
          type: 'varchar(255)',
          isPrimary: false,
          isNullable: false,
          isUnique: false,
          defaultValue: "'Untitled Schema'",
        },
        {
          id: 'col_projects_slug',
          name: 'slug',
          type: 'varchar(64)',
          isPrimary: false,
          isNullable: false,
          isUnique: true,
        },
        {
          id: 'col_projects_is_public',
          name: 'is_public',
          type: 'boolean',
          isPrimary: false,
          isNullable: false,
          isUnique: false,
          defaultValue: 'false',
        },
        {
          id: 'col_projects_schema_json',
          name: 'schema_json',
          type: 'jsonb',
          isPrimary: false,
          isNullable: false,
          isUnique: false,
        },
        {
          id: 'col_projects_updated_at',
          name: 'updated_at',
          type: 'timestamptz',
          isPrimary: false,
          isNullable: false,
          isUnique: false,
          defaultValue: 'now()',
        },
      ],
    },
  ],
  relations: [
    {
      id: 'rel_projects_users',
      sourceTableId: 'tbl_projects',
      sourceColumnId: 'col_projects_user_id',
      targetTableId: 'tbl_users',
      targetColumnId: 'col_users_id',
      cardinality: '1:N',
    },
  ],
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function useSchemaStore(initialSchema?: SchemaGraph) {
  const [schema, setSchema] = useState<SchemaGraph>(initialSchema ?? INITIAL_STARTER_SCHEMA);
  const [past, setPast] = useState<SchemaGraph[]>([]);
  const [future, setFuture] = useState<SchemaGraph[]>([]);

  const [projectTitle, setProjectTitle] = useState<string>('Relatia Starter Schema');
  const [projectSlug, setProjectSlug] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [canEdit, setCanEdit] = useState<boolean>(true);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedRelationId, setSelectedRelationId] = useState<string | null>(null);
  const [promptHistory, setPromptHistory] = useState<PromptHistoryItem[]>([]);
  const [hydrated, setHydrated] = useState<boolean>(Boolean(initialSchema));

  // Hydrate anonymous draft workspace from localStorage on mount (unless explicit initialSchema)
  useEffect(() => {
    if (initialSchema || typeof window === 'undefined') {
      setHydrated(true);
      return;
    }
    try {
      const raw = window.localStorage.getItem(LOCAL_WORKSPACE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          schema?: SchemaGraph;
          projectTitle?: string;
          projectSlug?: string | null;
          isPublic?: boolean;
          promptHistory?: PromptHistoryItem[];
        };
        if (parsed.schema && Array.isArray(parsed.schema.tables)) {
          setSchema(parsed.schema);
        }
        if (parsed.projectTitle) setProjectTitle(parsed.projectTitle);
        if (parsed.projectSlug !== undefined) setProjectSlug(parsed.projectSlug);
        if (typeof parsed.isPublic === 'boolean') setIsPublic(parsed.isPublic);
        if (Array.isArray(parsed.promptHistory)) setPromptHistory(parsed.promptHistory);
      }
    } catch {
      // Ignore malformed localStorage
    } finally {
      setHydrated(true);
    }
  }, [initialSchema]);

  // Persist anonymous draft workspace to localStorage
  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        LOCAL_WORKSPACE_KEY,
        JSON.stringify({
          schema,
          projectTitle,
          projectSlug,
          isPublic,
          promptHistory: promptHistory.slice(0, 12),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [hydrated, schema, projectTitle, projectSlug, isPublic, promptHistory]);

  const markDirty = useCallback(() => {
    setIsDirty(true);
    setSaveStatus('unsaved');
  }, []);

  const commitSchema = useCallback(
    (updater: (prev: SchemaGraph) => SchemaGraph) => {
      setSchema((prev) => {
        const next = updater(prev);
        setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), prev]);
        setFuture([]);
        return next;
      });
      markDirty();
    },
    [markDirty]
  );

  const replaceSchema = useCallback(
    (next: SchemaGraph) => {
      commitSchema(() => next);
      setSelectedTableId(null);
      setSelectedRelationId(null);
    },
    [commitSchema]
  );

  const loadRemoteSchema = useCallback(
    (meta: {
      schema: SchemaGraph;
      title: string;
      slug: string;
      isPublic: boolean;
      canEdit: boolean;
      updatedAt?: string;
    }) => {
      setSchema(meta.schema);
      setPast([]);
      setFuture([]);
      setSelectedTableId(null);
      setSelectedRelationId(null);
      setProjectTitle(meta.title);
      setProjectSlug(meta.slug);
      setIsPublic(meta.isPublic);
      setCanEdit(meta.canEdit);
      setIsDirty(false);
      setSaveStatus('saved');
      setLastSavedAt(meta.updatedAt ?? new Date().toISOString());
    },
    []
  );

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setSchema((current) => {
        setFuture((f) => [current, ...f.slice(0, MAX_HISTORY - 1)]);
        return previous;
      });
      markDirty();
      return prevPast.slice(0, -1);
    });
  }, [markDirty]);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setSchema((current) => {
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), current]);
        return next;
      });
      markDirty();
      return prevFuture.slice(1);
    });
  }, [markDirty]);

  const addTable = useCallback(
    (tableInput?: Partial<TableNode>): TableNode => {
      const tableId = tableInput?.id ?? makeId('tbl');
      const count = schema.tables.length;
      const defaultColumns: ColumnDef[] = tableInput?.columns ?? [
        {
          id: makeId('col'),
          name: 'id',
          type: 'uuid',
          isPrimary: true,
          isNullable: false,
          isUnique: true,
          defaultValue: 'gen_random_uuid()',
        },
        {
          id: makeId('col'),
          name: 'created_at',
          type: 'timestamptz',
          isPrimary: false,
          isNullable: false,
          isUnique: false,
          defaultValue: 'now()',
        },
      ];

      const newTable: TableNode = {
        id: tableId,
        name: tableInput?.name ?? `table_${count + 1}`,
        position: tableInput?.position ?? {
          x: 120 + (count % 3) * 320,
          y: 120 + Math.floor(count / 3) * 260,
        },
        columns: defaultColumns,
      };

      commitSchema((prev) => ({
        ...prev,
        tables: [...prev.tables, newTable],
      }));
      setSelectedTableId(tableId);
      return newTable;
    },
    [commitSchema, schema.tables.length]
  );

  const updateTable = useCallback(
    (tableId: string, updater: (table: TableNode) => TableNode) => {
      commitSchema((prev) => {
        const updatedTables = prev.tables.map((t) =>
          t.id === tableId ? updater(t) : t
        );
        const target = updatedTables.find((t) => t.id === tableId);
        const validColIds = new Set(target?.columns.map((c) => c.id) ?? []);
        const cleanedRelations = prev.relations.filter((rel) => {
          if (rel.sourceTableId === tableId && !validColIds.has(rel.sourceColumnId)) {
            return false;
          }
          if (rel.targetTableId === tableId && !validColIds.has(rel.targetColumnId)) {
            return false;
          }
          return true;
        });

        return {
          tables: updatedTables,
          relations: cleanedRelations,
        };
      });
    },
    [commitSchema]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      commitSchema((prev) => ({
        tables: prev.tables.filter((t) => t.id !== tableId),
        relations: prev.relations.filter(
          (r) => r.sourceTableId !== tableId && r.targetTableId !== tableId
        ),
      }));
      setSelectedTableId((curr) => (curr === tableId ? null : curr));
    },
    [commitSchema]
  );

  const updateTablePositions = useCallback(
    (positions: Record<string, { x: number; y: number }>) => {
      setSchema((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          positions[t.id] ? { ...t, position: positions[t.id] } : t
        ),
      }));
      markDirty();
    },
    [markDirty]
  );

  const addRelation = useCallback(
    (input: Omit<RelationEdge, 'id'>) => {
      commitSchema((prev) => {
        const duplicate = prev.relations.some(
          (r) =>
            r.sourceTableId === input.sourceTableId &&
            r.sourceColumnId === input.sourceColumnId &&
            r.targetTableId === input.targetTableId &&
            r.targetColumnId === input.targetColumnId
        );
        if (duplicate) return prev;

        const nextTables = prev.tables.map((t) => {
          if (t.id !== input.sourceTableId) return t;
          return {
            ...t,
            columns: t.columns.map((c) =>
              c.id === input.sourceColumnId ? { ...c, isForeignKey: true } : c
            ),
          };
        });

        return {
          tables: nextTables,
          relations: [...prev.relations, { ...input, id: makeId('rel') }],
        };
      });
    },
    [commitSchema]
  );

  const updateRelationCardinality = useCallback(
    (relationId: string, cardinality: Cardinality) => {
      commitSchema((prev) => ({
        ...prev,
        relations: prev.relations.map((r) =>
          r.id === relationId ? { ...r, cardinality } : r
        ),
      }));
    },
    [commitSchema]
  );

  const deleteRelation = useCallback(
    (relationId: string) => {
      commitSchema((prev) => ({
        ...prev,
        relations: prev.relations.filter((r) => r.id !== relationId),
      }));
      setSelectedRelationId((curr) => (curr === relationId ? null : curr));
    },
    [commitSchema]
  );

  const addPromptHistory = useCallback((entry: Omit<PromptHistoryItem, 'id' | 'timestamp'>) => {
    setPromptHistory((prev) => [
      {
        ...entry,
        id: makeId('prompt'),
        timestamp: new Date().toISOString(),
      },
      ...prev.slice(0, 11),
    ]);
  }, []);

  const markSaved = useCallback(
    (meta: { title: string; slug: string; isPublic: boolean; canEdit?: boolean }) => {
      setProjectTitle(meta.title);
      setProjectSlug(meta.slug);
      setIsPublic(meta.isPublic);
      if (meta.canEdit !== undefined) setCanEdit(meta.canEdit);
      setIsDirty(false);
      setSaveStatus('saved');
      setLastSavedAt(new Date().toISOString());
    },
    []
  );

  return {
    schema,
    projectTitle,
    setProjectTitle: (t: string) => {
      setProjectTitle(t);
      markDirty();
    },
    projectSlug,
    setProjectSlug,
    isPublic,
    setIsPublic,
    canEdit,
    setCanEdit,
    isDirty,
    saveStatus,
    setSaveStatus,
    lastSavedAt,
    selectedTableId,
    setSelectedTableId,
    selectedRelationId,
    setSelectedRelationId,
    promptHistory,
    addPromptHistory,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo,
    redo,
    replaceSchema,
    loadRemoteSchema,
    addTable,
    updateTable,
    deleteTable,
    updateTablePositions,
    addRelation,
    updateRelationCardinality,
    deleteRelation,
    markSaved,
  };
}
