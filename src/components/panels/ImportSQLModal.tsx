'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileCode2, Upload } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { parsePostgresDDL } from '@/hooks/useSqlGenerator';
import type { SchemaGraph } from '@/types/schema';

export interface ImportSQLModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (schema: SchemaGraph, mode: 'replace' | 'merge') => void;
}

const SAMPLE_DDL = `CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(255) NOT NULL UNIQUE,
  full_name varchar(160) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id),
  amount numeric(12,2) NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'unpaid',
  issued_at timestamptz NOT NULL DEFAULT now()
);`;

export function ImportSQLModal({ isOpen, onClose, onImport }: ImportSQLModalProps) {
  const [sqlInput, setSqlInput] = useState('');
  const [mode, setMode] = useState<'replace' | 'merge'>('replace');

  const parsed = useMemo(() => {
    if (!sqlInput.trim()) {
      return { schema: { tables: [], relations: [] }, warnings: [] };
    }
    return parsePostgresDDL(sqlInput);
  }, [sqlInput]);

  const handleImport = () => {
    if (parsed.schema.tables.length === 0) return;
    onImport(parsed.schema, mode);
    setSqlInput('');
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Import PostgreSQL DDL"
      subtitle="Paste CREATE TABLE and FOREIGN KEY statements to visualize them on the ERD canvas."
      maxWidthClassName="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={parsed.schema.tables.length === 0}
            onClick={handleImport}
          >
            <Upload className="h-3.5 w-3.5" />
            Import {parsed.schema.tables.length > 0 ? `(${parsed.schema.tables.length} Tables)` : 'SQL'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('replace')}
              className={[
                'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                mode === 'replace'
                  ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F3F4F6]'
                  : 'border-[#262B36] bg-[#12151C] text-[#9CA3AF] hover:text-[#F3F4F6]',
              ].join(' ')}
            >
              Replace Canvas
            </button>
            <button
              type="button"
              onClick={() => setMode('merge')}
              className={[
                'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                mode === 'merge'
                  ? 'border-[#3B82F6] bg-[#3B82F6]/15 text-[#F3F4F6]'
                  : 'border-[#262B36] bg-[#12151C] text-[#9CA3AF] hover:text-[#F3F4F6]',
              ].join(' ')}
            >
              Merge into Canvas
            </button>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSqlInput(SAMPLE_DDL)}
          >
            <FileCode2 className="h-3.5 w-3.5 text-[#10B981]" />
            Load Sample DDL
          </Button>
        </div>

        <textarea
          rows={11}
          value={sqlInput}
          onChange={(e) => setSqlInput(e.target.value)}
          placeholder="CREATE TABLE users (&#10;  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),&#10;  email varchar(255) NOT NULL UNIQUE&#10;);"
          spellCheck={false}
          className="w-full resize-y rounded-lg border border-[#262B36] bg-[#0B0D11] p-3 font-mono text-xs leading-relaxed text-[#F3F4F6] placeholder-[#4B5563] focus:border-[#3B82F6] focus:outline-none"
        />

        {/* Live Parse Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#262B36] bg-[#12151C] px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
            <span>Detected:</span>
            <Badge variant={parsed.schema.tables.length > 0 ? 'primary' : 'neutral'}>
              {parsed.schema.tables.length} tables
            </Badge>
            <Badge variant={parsed.schema.relations.length > 0 ? 'fk' : 'neutral'}>
              {parsed.schema.relations.length} relations
            </Badge>
          </div>
          {parsed.schema.tables.length > 0 && (
            <span className="truncate font-mono text-[11px] text-[#6B7280]">
              {parsed.schema.tables.map((t) => t.name).join(', ')}
            </span>
          )}
        </div>

        {parsed.warnings.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-2.5 text-xs text-[#F59E0B]">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="flex flex-col gap-0.5">
              {parsed.warnings.slice(0, 3).map((w, idx) => (
                <span key={idx}>{w}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
