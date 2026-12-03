/**
 * Shared TypeScript contracts for Relatia AI.
 * Single source of truth aligned with API_SPEC.md and PRD.md.
 */

export type Cardinality = '1:1' | '1:N' | 'N:M';
export type RelationCardinality = Cardinality;

export interface NodePosition {
  x: number;
  y: number;
}

export interface ColumnReference {
  tableId: string;
  columnId: string;
}

export interface ColumnDef {
  id: string;
  name: string;
  type: string;
  isPrimary: boolean;
  isNullable: boolean;
  isUnique: boolean;
  defaultValue?: string | null;
  isForeignKey?: boolean;
  references?: ColumnReference;
}

export interface TableNode {
  id: string;
  name: string;
  position: NodePosition;
  columns: ColumnDef[];
}

export interface RelationEdge {
  id: string;
  sourceTableId: string;
  sourceColumnId: string;
  targetTableId: string;
  targetColumnId: string;
  cardinality: Cardinality;
}

export interface SchemaGraph {
  tables: TableNode[];
  relations: RelationEdge[];
}

export interface User {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  createdAt: string;
}

/**
 * Public/serialized Project contract.
 * Note: `userId` is intentionally omitted by `serializeProject()` on API responses
 * to prevent owner UUID disclosure on shared or public projects.
 */
export interface Project {
  id: string;
  userId?: string | null;
  title: string;
  slug: string;
  isPublic: boolean;
  schemaJson: SchemaGraph;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary {
  id: string;
  title: string;
  slug: string;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// REST API Request & Response Contracts (API_SPEC.md Section 2)
// ---------------------------------------------------------------------------

export interface ApiErrorResponse {
  error: string;
}

export interface GenerateSchemaRequest {
  prompt: string;
  currentSchema?: SchemaGraph;
}

export type GenerateSchemaResponse = SchemaGraph;

export interface ListProjectsResponse {
  projects: ProjectSummary[];
}

export interface CreateProjectRequest {
  title?: string;
  isPublic?: boolean;
  schemaJson: SchemaGraph;
}

export interface CreateProjectResponse {
  project: Project;
  /** Returned for anonymous projects (`et1.<hmac>`). Send via `X-Edit-Token` header on mutations. */
  editToken?: string;
}

export interface GetProjectResponse {
  project: Project;
  /** Indicates whether the caller holds write ownership (authenticated owner or valid `editToken`). */
  canEdit?: boolean;
}

export interface UpdateProjectRequest {
  title?: string;
  isPublic?: boolean;
  schemaJson?: SchemaGraph;
  editToken?: string;
}

export interface UpdateProjectResponse {
  project: Project;
}

export interface DeleteProjectRequest {
  editToken?: string;
}

export interface DeleteProjectResponse {
  deleted: boolean;
}

// ---------------------------------------------------------------------------
// Common PostgreSQL Data Types Helper
// ---------------------------------------------------------------------------

export const POSTGRES_COLUMN_TYPES = [
  'uuid',
  'serial',
  'bigserial',
  'integer',
  'bigint',
  'smallint',
  'numeric(10,2)',
  'real',
  'double precision',
  'varchar(255)',
  'text',
  'boolean',
  'date',
  'timestamp',
  'timestamptz',
  'jsonb',
  'json',
  'inet',
  'bytea',
] as const;

export type PostgresColumnType = (typeof POSTGRES_COLUMN_TYPES)[number];
