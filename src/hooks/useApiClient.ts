'use client';

import { useCallback, useState } from 'react';
import type {
  Project,
  ProjectSummary,
  SchemaGraph,
} from '@/types/schema';

const EDIT_TOKENS_STORAGE_KEY = 'relatia_edit_tokens_v1';

export class ApiClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
  }
}

export interface SaveProjectResponse {
  project: Project;
  editToken?: string;
}

export interface GetProjectResult {
  project: Project;
  canEdit: boolean;
}

export interface ListProjectsResult {
  projects: ProjectSummary[];
  requiresAuth: boolean;
}

function readEditTokenMap(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(EDIT_TOKENS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeEditTokenMap(map: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(EDIT_TOKENS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredEditToken(slug: string): string | null {
  const map = readEditTokenMap();
  return map[slug] ?? null;
}

export function storeEditToken(slug: string, token: string): void {
  const map = readEditTokenMap();
  map[slug] = token;
  writeEditTokenMap(map);
}

export function removeStoredEditToken(slug: string): void {
  const map = readEditTokenMap();
  if (slug in map) {
    delete map[slug];
    writeEditTokenMap(map);
  }
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    // Response body is not JSON
  }
  return fallback;
}

function buildEditHeaders(slug: string, extra?: Record<string, string>): HeadersInit {
  const headers: Record<string, string> = { ...extra };
  const token = getStoredEditToken(slug);
  if (token) {
    headers['X-Edit-Token'] = token;
  }
  return headers;
}

export function useApiClient() {
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);

  const generateSchema = useCallback(
    async (prompt: string, currentSchema: SchemaGraph): Promise<SchemaGraph> => {
      setIsGenerating(true);
      try {
        const res = await fetch('/api/ai/generate', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt, currentSchema }),
        });

        if (!res.ok) {
          const message = await parseErrorMessage(
            res,
            res.status === 400
              ? 'Please enter a valid schema description.'
              : 'AI schema generation failed. Verify GEMINI_API_KEY on the server and try again.'
          );
          throw new ApiClientError(message, res.status);
        }

        const data = (await res.json()) as SchemaGraph;
        if (!data || !Array.isArray(data.tables) || !Array.isArray(data.relations)) {
          throw new ApiClientError('Received an invalid schema format from the server.', 502);
        }
        return data;
      } catch (err) {
        if (err instanceof ApiClientError) throw err;
        throw new ApiClientError(
          'Unable to reach the AI service. Check your connection and try again.',
          0
        );
      } finally {
        setIsGenerating(false);
      }
    },
    []
  );

  const listProjects = useCallback(async (): Promise<ListProjectsResult> => {
    setIsLoadingProjects(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'GET',
        credentials: 'same-origin',
      });

      if (res.status === 401) {
        return { projects: [], requiresAuth: true };
      }

      if (!res.ok) {
        const message = await parseErrorMessage(res, 'Failed to load saved projects.');
        throw new ApiClientError(message, res.status);
      }

      const data = (await res.json()) as { projects?: ProjectSummary[] };
      return {
        projects: Array.isArray(data.projects) ? data.projects : [],
        requiresAuth: false,
      };
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      throw new ApiClientError('Could not connect to the projects service.', 0);
    } finally {
      setIsLoadingProjects(false);
    }
  }, []);

  const saveProject = useCallback(
    async (payload: {
      slug?: string | null;
      title: string;
      isPublic: boolean;
      schemaJson: SchemaGraph;
      forceCreate?: boolean;
    }): Promise<SaveProjectResponse> => {
      setIsSaving(true);
      try {
        const isUpdate = Boolean(payload.slug) && !payload.forceCreate;
        const endpoint =
          isUpdate && payload.slug
            ? `/api/projects/${encodeURIComponent(payload.slug)}`
            : '/api/projects';
        const method = isUpdate ? 'PATCH' : 'POST';

        const headers =
          isUpdate && payload.slug
            ? buildEditHeaders(payload.slug, { 'Content-Type': 'application/json' })
            : { 'Content-Type': 'application/json' };

        const res = await fetch(endpoint, {
          method,
          credentials: 'same-origin',
          headers,
          body: JSON.stringify({
            title: payload.title,
            isPublic: payload.isPublic,
            schemaJson: payload.schemaJson,
          }),
        });

        if (!res.ok) {
          const fallback =
            res.status === 403
              ? 'Read-only project: you do not have edit permission. Use "Save as New Copy" instead.'
              : res.status === 404
                ? 'Project not found or you do not have permission to edit it.'
                : 'Failed to save project to PostgreSQL.';
          const message = await parseErrorMessage(res, fallback);
          throw new ApiClientError(message, res.status);
        }

        const data = (await res.json()) as {
          project?: Project;
          editToken?: string;
        };
        if (!data.project) {
          throw new ApiClientError('Invalid project response from server.', 502);
        }

        if (typeof data.editToken === 'string' && data.editToken.length > 0) {
          storeEditToken(data.project.slug, data.editToken);
        }

        return {
          project: data.project,
          editToken: data.editToken,
        };
      } catch (err) {
        if (err instanceof ApiClientError) throw err;
        throw new ApiClientError(
          'Unable to reach the server to save this project. Please try again.',
          0
        );
      } finally {
        setIsSaving(false);
      }
    },
    []
  );

  const getProjectBySlug = useCallback(async (slug: string): Promise<GetProjectResult> => {
    setIsLoadingProject(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`, {
        method: 'GET',
        credentials: 'same-origin',
        headers: buildEditHeaders(slug),
      });

      if (!res.ok) {
        const fallback =
          res.status === 404
            ? `Project "${slug}" was not found or is private.`
            : 'Failed to load project from server.';
        const message = await parseErrorMessage(res, fallback);
        throw new ApiClientError(message, res.status);
      }

      const data = (await res.json()) as {
        project?: Project;
        canEdit?: boolean;
      };
      if (!data.project) {
        throw new ApiClientError('Invalid project payload from server.', 502);
      }

      return {
        project: data.project,
        canEdit: typeof data.canEdit === 'boolean' ? data.canEdit : true,
      };
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      throw new ApiClientError('Unable to reach the server to load this project.', 0);
    } finally {
      setIsLoadingProject(false);
    }
  }, []);

  const deleteProject = useCallback(async (slug: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(slug)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildEditHeaders(slug),
      });

      if (!res.ok) {
        const fallback =
          res.status === 403
            ? 'You do not have permission to delete this project.'
            : res.status === 404
              ? 'Project not found.'
              : 'Failed to delete project.';
        const message = await parseErrorMessage(res, fallback);
        throw new ApiClientError(message, res.status);
      }

      removeStoredEditToken(slug);
      return true;
    } catch (err) {
      if (err instanceof ApiClientError) throw err;
      throw new ApiClientError('Unable to reach the server to delete this project.', 0);
    }
  }, []);

  const hasEditToken = useCallback((slug: string | null): boolean => {
    if (!slug) return false;
    return Boolean(getStoredEditToken(slug));
  }, []);

  return {
    isGenerating,
    isSaving,
    isLoadingProject,
    isLoadingProjects,
    generateSchema,
    listProjects,
    saveProject,
    getProjectBySlug,
    deleteProject,
    hasEditToken,
  };
}
