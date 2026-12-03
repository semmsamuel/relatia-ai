'use client';

import React, { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { KeyRound, Link2, Pencil, Table2, Trash2 } from 'lucide-react';
import type { TableNode as SchemaTableNode } from '@/types/schema';

export interface TableFlowNodeData extends Record<string, unknown> {
  table: SchemaTableNode;
  fkColumnIds: string[];
  onEditTable: (tableId: string) => void;
  onDeleteTable: (tableId: string) => void;
}

export type TableFlowNode = Node<TableFlowNodeData, 'tableNode'>;

function TableNodeComponent({ data, selected }: NodeProps<TableFlowNode>) {
  const { table, fkColumnIds, onEditTable, onDeleteTable } = data;
  const fkSet = new Set(fkColumnIds);

  return (
    <div
      className={[
        'group min-w-[264px] max-w-[320px] rounded-lg border bg-[#181C25] text-[#F3F4F6] shadow-xl shadow-black/40 transition-all duration-150',
        selected
          ? 'border-[#3B82F6] ring-2 ring-[#3B82F6]/30 shadow-blue-500/10'
          : 'border-[#262B36] hover:border-[#343B4B]',
      ].join(' ')}
    >
      {/* Table Header (#1F2430 per Design.md) */}
      <div className="flex items-center justify-between gap-2 rounded-t-[7px] border-b border-[#262B36] bg-[#1F2430] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Table2 className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" aria-hidden="true" />
          <span
            className="truncate font-mono text-[13px] font-semibold tracking-tight text-[#F3F4F6]"
            title={table.name}
          >
            {table.name}
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <span className="mr-1 rounded bg-[#12151C] px-1.5 py-0.5 font-mono text-[10px] text-[#6B7280]">
            {table.columns.length}
          </span>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onEditTable(table.id);
            }}
            aria-label={`Edit table ${table.name}`}
            title="Edit table"
            className="nodrag nopan rounded p-1 text-[#9CA3AF] opacity-0 transition-all hover:bg-[#262B36] hover:text-[#F3F4F6] group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onDeleteTable(table.id);
            }}
            aria-label={`Delete table ${table.name}`}
            title="Delete table"
            className="nodrag nopan rounded p-1 text-[#9CA3AF] opacity-0 transition-all hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Columns List */}
      <div className="divide-y divide-[#262B36]/50 py-1">
        {table.columns.length === 0 ? (
          <div className="px-3 py-2.5 text-center font-mono text-[11px] text-[#6B7280]">
            No columns — double-click to add
          </div>
        ) : (
          table.columns.map((col) => {
            const isFk = Boolean(col.isForeignKey) || fkSet.has(col.id);
            return (
              <div
                key={col.id}
                className="relative flex items-center justify-between gap-3 px-3 py-1.5 font-mono text-[12px] transition-colors hover:bg-[#1F2430]/60"
              >
                {/* Left Target Handle */}
                <Handle
                  id={`${col.id}__target`}
                  type="target"
                  position={Position.Left}
                  className="!h-2.5 !w-2.5 !border-2 !border-[#181C25] !bg-[#10B981] transition-transform hover:!scale-125"
                  style={{ left: -5 }}
                />

                {/* Key Badges & Column Name */}
                <div className="flex min-w-0 items-center gap-1.5">
                  {col.isPrimary && (
                    <span
                      title="Primary Key"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#F59E0B]/15 px-1 py-0.5 text-[10px] font-semibold leading-none text-[#F59E0B] border border-[#F59E0B]/30"
                    >
                      <KeyRound className="h-2.5 w-2.5" aria-hidden="true" />
                      PK
                    </span>
                  )}
                  {isFk && (
                    <span
                      title="Foreign Key"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#10B981]/15 px-1 py-0.5 text-[10px] font-semibold leading-none text-[#10B981] border border-[#10B981]/30"
                    >
                      <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                      FK
                    </span>
                  )}
                  {!col.isPrimary && !isFk && (
                    <span
                      aria-hidden="true"
                      className={[
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        col.isNullable ? 'bg-[#343B4B]' : 'bg-[#6B7280]',
                      ].join(' ')}
                    />
                  )}

                  <span
                    className={[
                      'truncate',
                      col.isPrimary ? 'font-semibold text-[#F3F4F6]' : 'text-[#E5E7EB]',
                    ].join(' ')}
                    title={col.name}
                  >
                    {col.name}
                  </span>

                  {col.isUnique && !col.isPrimary && (
                    <span
                      title="Unique"
                      className="shrink-0 text-[10px] font-medium text-[#60A5FA]"
                    >
                      UQ
                    </span>
                  )}
                  {!col.isNullable && !col.isPrimary && (
                    <span
                      title="Not Null"
                      className="shrink-0 text-[10px] font-medium text-[#6B7280]"
                    >
                      *
                    </span>
                  )}
                </div>

                {/* Right-aligned Column Data Type (--text-muted per Design.md) */}
                <span
                  className="shrink-0 text-right font-mono text-[11px] text-[#6B7280]"
                  title={col.defaultValue ? `DEFAULT ${col.defaultValue}` : col.type}
                >
                  {col.type}
                </span>

                {/* Right Source Handle */}
                <Handle
                  id={`${col.id}__source`}
                  type="source"
                  position={Position.Right}
                  className="!h-2.5 !w-2.5 !border-2 !border-[#181C25] !bg-[#3B82F6] transition-transform hover:!scale-125"
                  style={{ right: -5 }}
                />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export const TableNode = memo(TableNodeComponent);
