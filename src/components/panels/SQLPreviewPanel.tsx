'use client';

import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

export interface SQLPreviewPanelProps {
  isOpen: boolean;
  sql: string;
  projectTitle: string;
  tableCount: number;
  relationCount: number;
  onClose: () => void;
  onCopied?: () => void;
  onDownloaded?: () => void;
}

const SQL_KEYWORDS = new Set([
  'CREATE',
  'TABLE',
  'PRIMARY',
  'KEY',
  'FOREIGN',
  'REFERENCES',
  'NOT',
  'NULL',
  'UNIQUE',
  'DEFAULT',
  'ALTER',
  'ADD',
  'CONSTRAINT',
  'ON',
  'DELETE',
  'CASCADE',
  'INDEX',
]);

const PG_TYPES = new Set([
  'uuid',
  'varchar',
  'text',
  'integer',
  'int',
  'bigint',
  'smallint',
  'serial',
  'bigserial',
  'boolean',
  'bool',
  'timestamp',
  'timestamptz',
  'date',
  'jsonb',
  'json',
  'numeric',
  'decimal',
  'real',
  'double',
  'bytea',
]);

function highlightSqlLine(line: string): React.ReactNode {
  if (line.trimStart().startsWith('--')) {
    return <span className="text-[#6B7280] italic">{line}</span>;
  }

  const tokens = line.split(/(\s+|'[^']*'|"(?:[^"]|"")*"|[(),;])/g);
  return tokens.map((token, index) => {
    if (!token) return null;
    if (/^'[^']*'$/.test(token)) {
      return (
        <span key={index} className="text-[#F59E0B]">
          {token}
        </span>
      );
    }
    if (SQL_KEYWORDS.has(token.toUpperCase())) {
      return (
        <span key={index} className="font-semibold text-[#8B5CF6]">
          {token}
        </span>
      );
    }
    const baseType = token.toLowerCase().replace(/\(.*$/, '');
    if (PG_TYPES.has(baseType)) {
      return (
        <span key={index} className="text-[#10B981]">
          {token}
        </span>
      );
    }
    if (/^[(),;]$/.test(token)) {
      return (
        <span key={index} className="text-[#6B7280]">
          {token}
        </span>
      );
    }
    return (
      <span key={index} className="text-[#F3F4F6]">
        {token}
      </span>
    );
  });
}

export function SQLPreviewPanel({
  isOpen,
  sql,
  projectTitle,
  tableCount,
  relationCount,
  onClose,
  onCopied,
  onDownloaded,
}: SQLPreviewPanelProps) {
  const [copied, setCopied] = useState(false);

  const lines = useMemo(() => sql.split('\n'), [sql]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied(true);
      onCopied?.();
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for non-HTTPS clipboard contexts
      const el = document.createElement('textarea');
      el.value = sql;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      onCopied?.();
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const safeName =
      projectTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'relatia_schema';
    const blob = new Blob([sql], { type: 'application/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}.sql`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onDownloaded?.();
  };

  return (
    <aside
      aria-label="PostgreSQL DDL Preview"
      className="z-20 flex h-full w-[380px] shrink-0 flex-col border-l border-[#262B36] bg-[#12151C] pt-16"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#262B36] px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-md border border-[#10B981]/30 bg-[#10B981]/15 text-[#10B981]">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <h2 className="text-[14px] font-semibold tracking-tight text-[#F3F4F6]">
            PostgreSQL DDL
          </h2>
          <Badge variant="neutral">
            {tableCount}T · {relationCount}R
          </Badge>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close SQL preview"
          className="rounded-md p-1 text-[#9CA3AF] transition-colors hover:bg-[#1F2430] hover:text-[#F3F4F6] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Action Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#262B36] bg-[#181C25]/50 px-4 py-2.5">
        <span className="font-mono text-[11px] text-[#6B7280]">
          PostgreSQL 16+
        </span>
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={handleCopy}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#10B981]" />
                <span className="text-[#10B981]">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy SQL</span>
              </>
            )}
          </Button>
          <Button variant="primary" size="sm" onClick={handleDownload}>
            <Download className="h-3.5 w-3.5" />
            <span>Download .sql</span>
          </Button>
        </div>
      </div>

      {/* Highlighted Code Block */}
      <div className="flex-1 overflow-auto bg-[#0B0D11] p-3 font-mono text-[12px] leading-relaxed">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-[#181C25]/50">
                <td className="w-8 select-none pr-3 text-right align-top text-[11px] text-[#4B5563]">
                  {idx + 1}
                </td>
                <td className="whitespace-pre">{highlightSqlLine(line)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </aside>
  );
}
