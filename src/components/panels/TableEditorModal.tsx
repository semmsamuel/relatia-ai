'use client';

import React, { useEffect, useState } from 'react';
import { KeyRound, Link2, Plus, Trash2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import type { ColumnDef, TableNode } from '@/types/schema';

export interface TableEditorModalProps {
  isOpen: boolean;
  table: TableNode | null;
  onClose: () => void;
  onSave: (table: TableNode) => void;
  onDelete?: (tableId: string) => void;
}

const PG_TYPE_SUGGESTIONS = [
  'uuid',
  'serial',
  'bigserial',
  'varchar(255)',
  'varchar(64)',
  'text',
  'integer',
  'bigint',
  'numeric(12,2)',
  'boolean',
  'timestamptz',
  'timestamp',
  'date',
  'jsonb',
];

function createColumn(index: number): ColumnDef {
  return {
    id: `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: `column_${index + 1}`,
    type: 'varchar(255)',
    isPrimary: false,
    isForeignKey: false,
    isNullable: true,
    isUnique: false,
  };
}

export function TableEditorModal({
  isOpen,
  table,
  onClose,
  onSave,
  onDelete,
}: TableEditorModalProps) {
  const [name, setName] = useState('');
  const [columns, setColumns] = useState<ColumnDef[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (table) {
      setName(table.name);
      setColumns(table.columns.map((c) => ({ ...c })));
    } else {
      setName('new_table');
      setColumns([
        {
          id: `col_${Date.now().toString(36)}_pk`,
          name: 'id',
          type: 'uuid',
          isPrimary: true,
          isForeignKey: false,
          isNullable: false,
          isUnique: true,
          defaultValue: 'gen_random_uuid()',
        },
        {
          id: `col_${Date.now().toString(36)}_created`,
          name: 'created_at',
          type: 'timestamptz',
          isPrimary: false,
          isForeignKey: false,
          isNullable: false,
          isUnique: false,
          defaultValue: 'now()',
        },
      ]);
    }
    setError(null);
  }, [isOpen, table]);

  const updateColumn = (id: string, patch: Partial<ColumnDef>) => {
    setColumns((prev) =>
      prev.map((col) => {
        if (col.id !== id) return col;
        const next = { ...col, ...patch };
        if (patch.isPrimary) {
          next.isNullable = false;
        }
        return next;
      })
    );
  };

  const removeColumn = (id: string) => {
    setColumns((prev) => prev.filter((c) => c.id !== id));
  };

  const handleSave = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Table name is required.');
      return;
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(trimmedName)) {
      setError('Use a valid PostgreSQL identifier (letters, numbers, underscores).');
      return;
    }
    if (columns.length === 0) {
      setError('Add at least one column.');
      return;
    }

    const colNames = new Set<string>();
    for (const col of columns) {
      const cName = col.name.trim();
      if (!cName) {
        setError('All columns must have a name.');
        return;
      }
      if (colNames.has(cName.toLowerCase())) {
        setError(`Duplicate column name: "${cName}"`);
        return;
      }
      colNames.add(cName.toLowerCase());
    }

    onSave({
      id: table?.id ?? `tbl_${Date.now().toString(36)}`,
      name: trimmedName,
      position: table?.position ?? { x: 140, y: 140 },
      columns: columns.map((c) => ({
        ...c,
        name: c.name.trim(),
        type: c.type.trim() || 'text',
        defaultValue: c.defaultValue?.trim() ? c.defaultValue.trim() : undefined,
      })),
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={table ? `Edit Table: ${table.name}` : 'Create New Table'}
      subtitle="Configure PostgreSQL table name, columns, keys, and constraints."
      maxWidthClassName="max-w-3xl"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <div>
            {table && onDelete && (
              <Button
                variant="danger"
                size="md"
                onClick={() => {
                  onDelete(table.id);
                  onClose();
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Table
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" size="md" onClick={handleSave}>
              {table ? 'Save Changes' : 'Create Table'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Table Name */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="table-name-input"
            className="text-xs font-medium text-[#9CA3AF]"
          >
            Table Name
          </label>
          <input
            id="table-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. order_items"
            className="w-full rounded-md border border-[#262B36] bg-[#0B0D11] px-3 py-2 font-mono text-xs text-[#F3F4F6] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
          />
        </div>

        {/* Columns */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#9CA3AF]">
              Columns ({columns.length})
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setColumns((prev) => [...prev, createColumn(prev.length)])}
            >
              <Plus className="h-3.5 w-3.5 text-[#3B82F6]" />
              Add Column
            </Button>
          </div>

          <datalist id="pg-types-list">
            {PG_TYPE_SUGGESTIONS.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>

          <div className="overflow-x-auto rounded-lg border border-[#262B36] bg-[#0B0D11]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#262B36] bg-[#12151C] text-[11px] font-medium text-[#9CA3AF]">
                  <th className="px-2.5 py-2">Name</th>
                  <th className="px-2.5 py-2">PostgreSQL Type</th>
                  <th className="px-2 py-2 text-center">Flags</th>
                  <th className="px-2.5 py-2">Default</th>
                  <th className="w-9 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262B36]/60">
                {columns.map((col) => (
                  <tr key={col.id} className="hover:bg-[#181C25]/50">
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        value={col.name}
                        onChange={(e) => updateColumn(col.id, { name: e.target.value })}
                        aria-label="Column name"
                        className="w-36 rounded border border-[#262B36] bg-[#12151C] px-2 py-1 font-mono text-xs text-[#F3F4F6] focus:border-[#3B82F6] focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        list="pg-types-list"
                        value={col.type}
                        onChange={(e) => updateColumn(col.id, { type: e.target.value })}
                        aria-label="Column type"
                        className="w-36 rounded border border-[#262B36] bg-[#12151C] px-2 py-1 font-mono text-xs text-[#10B981] focus:border-[#3B82F6] focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateColumn(col.id, { isPrimary: !col.isPrimary })}
                          title="Primary Key"
                          className={[
                            'inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-mono text-[10px] font-semibold border transition-colors cursor-pointer',
                            col.isPrimary
                              ? 'border-[#F59E0B]/40 bg-[#F59E0B]/15 text-[#F59E0B]'
                              : 'border-[#262B36] bg-[#12151C] text-[#6B7280] hover:text-[#9CA3AF]',
                          ].join(' ')}
                        >
                          <KeyRound className="h-2.5 w-2.5" />
                          PK
                        </button>
                        <button
                          type="button"
                          onClick={() => updateColumn(col.id, { isForeignKey: !col.isForeignKey })}
                          title="Foreign Key"
                          className={[
                            'inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-mono text-[10px] font-semibold border transition-colors cursor-pointer',
                            col.isForeignKey
                              ? 'border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981]'
                              : 'border-[#262B36] bg-[#12151C] text-[#6B7280] hover:text-[#9CA3AF]',
                          ].join(' ')}
                        >
                          <Link2 className="h-2.5 w-2.5" />
                          FK
                        </button>
                        <button
                          type="button"
                          onClick={() => updateColumn(col.id, { isUnique: !col.isUnique })}
                          title="Unique"
                          className={[
                            'rounded px-1.5 py-1 font-mono text-[10px] font-semibold border transition-colors cursor-pointer',
                            col.isUnique
                              ? 'border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#60A5FA]'
                              : 'border-[#262B36] bg-[#12151C] text-[#6B7280] hover:text-[#9CA3AF]',
                          ].join(' ')}
                        >
                          UQ
                        </button>
                        <button
                          type="button"
                          onClick={() => updateColumn(col.id, { isNullable: !col.isNullable })}
                          title="Not Null"
                          className={[
                            'rounded px-1.5 py-1 font-mono text-[10px] font-semibold border transition-colors cursor-pointer',
                            !col.isNullable
                              ? 'border-[#9CA3AF]/40 bg-[#262B36] text-[#F3F4F6]'
                              : 'border-[#262B36] bg-[#12151C] text-[#6B7280] hover:text-[#9CA3AF]',
                          ].join(' ')}
                        >
                          NN
                        </button>
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        value={col.defaultValue ?? ''}
                        onChange={(e) => updateColumn(col.id, { defaultValue: e.target.value })}
                        placeholder="e.g. now()"
                        aria-label="Default value"
                        className="w-32 rounded border border-[#262B36] bg-[#12151C] px-2 py-1 font-mono text-xs text-[#F59E0B] placeholder-[#4B5563] focus:border-[#3B82F6] focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeColumn(col.id)}
                        aria-label={`Remove column ${col.name}`}
                        className="rounded p-1 text-[#6B7280] transition-colors hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
}
