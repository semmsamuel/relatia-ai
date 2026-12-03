'use client';

import React, { useCallback, useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type NodeChange,
  type NodeTypes,
  type EdgeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Cardinality, SchemaGraph } from '@/types/schema';
import { TableNode, type TableFlowNode } from './TableNode';
import { ERDEdge, type ERDFlowEdge } from './ERDEdge';

export interface FlowCanvasProps {
  schema: SchemaGraph;
  selectedTableId: string | null;
  selectedRelationId: string | null;
  fitViewTrigger: number;
  onSelectTable: (tableId: string | null) => void;
  onSelectRelation: (relationId: string | null) => void;
  onEditTable: (tableId: string) => void;
  onDeleteTable: (tableId: string) => void;
  onPositionsChange: (positions: Record<string, { x: number; y: number }>) => void;
  onConnectColumns: (params: {
    sourceTableId: string;
    sourceColumnId: string;
    targetTableId: string;
    targetColumnId: string;
  }) => void;
  onCycleCardinality: (relationId: string, next: Cardinality) => void;
  onDeleteRelation: (relationId: string) => void;
}

const nodeTypes: NodeTypes = {
  tableNode: TableNode,
};

const edgeTypes: EdgeTypes = {
  erdEdge: ERDEdge,
};

function stripHandleSuffix(handleId: string | null | undefined): string | null {
  if (!handleId) return null;
  return handleId.replace(/__(source|target)$/, '');
}

export function FlowCanvas({
  schema,
  selectedTableId,
  selectedRelationId,
  fitViewTrigger,
  onSelectTable,
  onSelectRelation,
  onEditTable,
  onDeleteTable,
  onPositionsChange,
  onConnectColumns,
  onCycleCardinality,
  onDeleteRelation,
}: FlowCanvasProps) {
  const { fitView } = useReactFlow();

  // Compute FK column IDs per table from relations
  const fkColumnsByTable = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const rel of schema.relations) {
      const list = map.get(rel.sourceTableId) ?? [];
      list.push(rel.sourceColumnId);
      map.set(rel.sourceTableId, list);
    }
    return map;
  }, [schema.relations]);

  const derivedNodes = useMemo<TableFlowNode[]>(
    () =>
      schema.tables.map((table) => ({
        id: table.id,
        type: 'tableNode',
        position: table.position,
        selected: table.id === selectedTableId,
        data: {
          table,
          fkColumnIds: fkColumnsByTable.get(table.id) ?? [],
          onEditTable,
          onDeleteTable,
        },
      })),
    [schema.tables, selectedTableId, fkColumnsByTable, onEditTable, onDeleteTable]
  );

  const derivedEdges = useMemo<ERDFlowEdge[]>(
    () =>
      schema.relations.map((rel) => ({
        id: rel.id,
        type: 'erdEdge',
        source: rel.sourceTableId,
        sourceHandle: `${rel.sourceColumnId}__source`,
        target: rel.targetTableId,
        targetHandle: `${rel.targetColumnId}__target`,
        selected: rel.id === selectedRelationId,
        animated: rel.id === selectedRelationId,
        data: {
          cardinality: rel.cardinality,
          onCycleCardinality,
          onDeleteRelation,
        },
      })),
    [schema.relations, selectedRelationId, onCycleCardinality, onDeleteRelation]
  );

  const [nodes, setNodes, onNodesChangeInternal] = useNodesState<TableFlowNode>(derivedNodes);
  const [edges, setEdges, onEdgesChangeInternal] = useEdgesState<ERDFlowEdge>(derivedEdges);

  useEffect(() => {
    setNodes(derivedNodes);
  }, [derivedNodes, setNodes]);

  useEffect(() => {
    setEdges(derivedEdges);
  }, [derivedEdges, setEdges]);

  useEffect(() => {
    if (fitViewTrigger > 0) {
      const timer = window.setTimeout(() => {
        fitView({ padding: 0.22, duration: 320 });
      }, 40);
      return () => window.clearTimeout(timer);
    }
  }, [fitViewTrigger, fitView]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<TableFlowNode>[]) => {
      onNodesChangeInternal(changes);

      const moved: Record<string, { x: number; y: number }> = {};
      let hasDragEnd = false;

      for (const change of changes) {
        if (change.type === 'position' && change.position && change.dragging === false) {
          moved[change.id] = {
            x: Math.round(change.position.x),
            y: Math.round(change.position.y),
          };
          hasDragEnd = true;
        }
      }

      if (hasDragEnd) {
        onPositionsChange(moved);
      }
    },
    [onNodesChangeInternal, onPositionsChange]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const sourceColId = stripHandleSuffix(connection.sourceHandle);
      const targetColId = stripHandleSuffix(connection.targetHandle);
      if (!sourceColId || !targetColId) return;

      onConnectColumns({
        sourceTableId: connection.source,
        sourceColumnId: sourceColId,
        targetTableId: connection.target,
        targetColumnId: targetColId,
      });
    },
    [onConnectColumns]
  );

  return (
    <div className="relative h-full w-full bg-[#0B0D11]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onEdgesChange={onEdgesChangeInternal}
        onConnect={handleConnect}
        onNodeClick={(_event, node) => {
          onSelectTable(node.id);
          onSelectRelation(null);
        }}
        onNodeDoubleClick={(_event, node) => {
          onEditTable(node.id);
        }}
        onEdgeClick={(_event, edge) => {
          onSelectRelation(edge.id);
          onSelectTable(null);
        }}
        onPaneClick={() => {
          onSelectTable(null);
          onSelectRelation(null);
        }}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        minZoom={0.2}
        maxZoom={2}
        snapToGrid
        snapGrid={[16, 16]}
        proOptions={{ hideAttribution: true }}
        className="relatia-flow"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.25}
          color="#1E232D"
          bgColor="#0B0D11"
        />

        <Controls
          position="bottom-left"
          showInteractive={false}
          className="!mb-12 !ml-4 !rounded-lg !border !border-[#262B36] !bg-[#12151C] !shadow-xl"
        />

        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(node) => (node.selected ? '#3B82F6' : '#1F2430')}
          nodeStrokeColor="#262B36"
          maskColor="rgba(11, 13, 17, 0.72)"
          className="!mb-4 !mr-4 !rounded-lg !border !border-[#262B36] !bg-[#12151C] !shadow-xl"
        />
      </ReactFlow>

      {/* Subtle Bottom-Left Legend */}
      <div className="pointer-events-none absolute bottom-3 left-4 z-10 hidden items-center gap-3 rounded-lg border border-[#262B36]/80 bg-[#12151C]/90 px-3 py-1.5 text-[11px] text-[#9CA3AF] backdrop-blur-md md:flex">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
          PK
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-[#10B981]" />
          FK / Relation
        </span>
        <span className="text-[#6B7280]">|</span>
        <span className="text-[#6B7280]">Double-click table to edit • Drag handles to link</span>
      </div>
    </div>
  );
}
