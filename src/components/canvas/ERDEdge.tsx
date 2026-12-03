'use client';

import React, { memo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { Trash2 } from 'lucide-react';
import type { Cardinality } from '@/types/schema';

export interface ERDFlowEdgeData extends Record<string, unknown> {
  cardinality: Cardinality;
  onCycleCardinality: (edgeId: string, next: Cardinality) => void;
  onDeleteRelation: (edgeId: string) => void;
}

export type ERDFlowEdge = Edge<ERDFlowEdgeData, 'erdEdge'>;

const NEXT_CARDINALITY: Record<Cardinality, Cardinality> = {
  '1:N': '1:1',
  '1:1': 'N:M',
  'N:M': '1:N',
};

function ERDEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}: EdgeProps<ERDFlowEdge>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  const cardinality: Cardinality = data?.cardinality ?? '1:N';
  const strokeColor = selected ? '#3B82F6' : '#10B981';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: selected ? 2.25 : 1.75,
          transition: 'stroke 150ms ease, stroke-width 150ms ease',
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            pointerEvents: 'all',
          }}
          className="nodrag nopan flex items-center gap-1"
        >
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              data?.onCycleCardinality(id, NEXT_CARDINALITY[cardinality]);
            }}
            title="Click to cycle cardinality (1:N → 1:1 → N:M)"
            className={[
              'rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none shadow-md transition-colors cursor-pointer',
              selected
                ? 'border-[#3B82F6] bg-[#181C25] text-[#60A5FA]'
                : 'border-[#10B981]/40 bg-[#12151C]/95 text-[#10B981] hover:border-[#10B981] hover:bg-[#181C25]',
            ].join(' ')}
          >
            {cardinality}
          </button>

          {selected && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                data?.onDeleteRelation(id);
              }}
              aria-label="Delete relation"
              title="Delete relation"
              className="rounded-md border border-red-500/40 bg-[#12151C] p-1 text-red-400 shadow-md transition-colors hover:bg-red-500/20 cursor-pointer"
            >
              <Trash2 className="h-2.5 w-2.5" />
            </button>
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const ERDEdge = memo(ERDEdgeComponent);
