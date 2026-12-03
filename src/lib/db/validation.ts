import { z } from "zod";

const id = z.string().min(1).max(100);
const name = z.string().min(1).max(255);

export const columnSchema = z.object({
  id,
  name,
  type: z.string().min(1).max(100),
  isPrimary: z.boolean(),
  isNullable: z.boolean(),
  isUnique: z.boolean(),
  defaultValue: z.string().max(255).nullish(),
}).passthrough();

export const tableSchema = z.object({
  id,
  name,
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
  columns: z.array(columnSchema).max(200),
}).passthrough();

export const relationSchema = z.object({
  id,
  sourceTableId: id,
  sourceColumnId: id,
  targetTableId: id,
  targetColumnId: id,
  cardinality: z.enum(["1:1", "1:N", "N:M"]),
}).passthrough();

export const schemaGraphSchema = z.object({
  tables: z.array(tableSchema).max(100),
  relations: z.array(relationSchema).max(500),
});

export const createProjectSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  isPublic: z.boolean().optional(),
  schemaJson: schemaGraphSchema,
}).strict();

export const patchProjectSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    isPublic: z.boolean().optional(),
    schemaJson: schemaGraphSchema.optional(),
    editToken: z.string().min(1).max(128).optional(),
  })
  .strict()
  .refine(
    (v) => v.title !== undefined || v.isPublic !== undefined || v.schemaJson !== undefined,
    "No fields to update",
  );

export const deleteProjectBodySchema = z
  .object({
    editToken: z.string().min(1).max(128).optional(),
  })
  .strict();

export const generateSchemaBody = z.object({
  prompt: z.string().trim().min(1).max(4000),
  currentSchema: schemaGraphSchema.optional(),
}).strict();

export const slugParam = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
