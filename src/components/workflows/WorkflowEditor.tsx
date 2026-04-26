import { useCallback, useEffect, useMemo } from "react";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  addEdge,
  MarkerType,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MessageCircle, Plus, Ticket, GitBranch, Webhook } from "lucide-react";

export type WorkflowNodeKind = "trigger" | "condition" | "action" | "webhook";

type WorkflowNodeData = {
  label: string;
  kind: WorkflowNodeKind;
  config?: Record<string, unknown>;
};

export type WorkflowFlowNode = Node<WorkflowNodeData>;

type WorkflowEditorProps = {
  nodes: WorkflowFlowNode[];
  edges: Edge[];
  onChange: (nodes: WorkflowFlowNode[], edges: Edge[], n8nPayload: { nodes: unknown[]; connections: Record<string, unknown> }) => void;
};

const nodeTemplates: Record<WorkflowNodeKind, { label: string; icon: typeof MessageCircle; colorClass: string }> = {
  trigger: { label: "Mensagem recebida", icon: MessageCircle, colorClass: "bg-primary text-primary-foreground" },
  condition: { label: "Condição", icon: GitBranch, colorClass: "bg-accent text-accent-foreground" },
  action: { label: "Criar ticket", icon: Ticket, colorClass: "bg-success text-success-foreground" },
  webhook: { label: "Webhook/API", icon: Webhook, colorClass: "bg-warning text-warning-foreground" },
};

const starterNodes: WorkflowFlowNode[] = [
  { id: "trigger-1", type: "default", position: { x: 40, y: 120 }, data: { label: "Mensagem recebida", kind: "trigger", config: { trigger: "message_received" } } },
  { id: "condition-1", type: "default", position: { x: 330, y: 120 }, data: { label: "Contém palavra-chave", kind: "condition", config: { field: "message", operator: "contains", value: "problema" } } },
  { id: "action-1", type: "default", position: { x: 650, y: 120 }, data: { label: "Criar ticket Zoho", kind: "action", config: { type: "create_ticket", integration: "zoho" } } },
];

export const starterEdges: Edge[] = [
  { id: "trigger-1-condition-1", source: "trigger-1", target: "condition-1" },
  { id: "condition-1-action-1", source: "condition-1", target: "action-1" },
];

export function getStarterWorkflow() {
  return { nodes: starterNodes, edges: starterEdges, n8nPayload: toN8nPayload(starterNodes, starterEdges) };
}

function toN8nPayload(nodes: WorkflowFlowNode[], edges: Edge[]) {
  const n8nNodes = nodes.map((node) => ({
    id: node.id,
    name: node.data.label,
    type: node.data.kind === "trigger" ? "hub.evolutionTrigger" : node.data.kind === "condition" ? "n8n-nodes-base.if" : node.data.kind === "webhook" ? "n8n-nodes-base.httpRequest" : "hub.createTicket",
    typeVersion: 1,
    position: [node.position.x, node.position.y],
    parameters: node.data.config ?? {},
  }));

  const connections = edges.reduce<Record<string, unknown>>((acc, edge) => {
    const source = nodes.find((node) => node.id === edge.source)?.data.label ?? edge.source;
    const target = nodes.find((node) => node.id === edge.target)?.data.label ?? edge.target;
    const current = (acc[source] as { main?: unknown[][] } | undefined) ?? { main: [[]] };
    current.main![0].push({ node: target, type: "main", index: 0 });
    acc[source] = current;
    return acc;
  }, {});

  return { nodes: n8nNodes, connections };
}

function NodeCard({ data }: { data: WorkflowNodeData }) {
  const template = nodeTemplates[data.kind];
  const Icon = template.icon;

  return (
    <div className="group relative min-w-52 rounded-lg border border-border bg-card/95 shadow-card overflow-hidden transition-all hover:shadow-lg hover:-translate-y-0.5">
      <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !bg-primary !border-background/80" />
      <div className={`flex items-center gap-2 px-3 py-2 text-xs font-semibold ${template.colorClass}`}>
        <Icon className="h-3.5 w-3.5" />
        {data.label}
      </div>
      <div className="px-3 py-2 text-[11px] text-muted-foreground min-h-14">
        {Object.entries(data.config ?? {}).slice(0, 2).map(([key, value]) => (
          <div key={key} className="truncate"><span className="font-medium text-foreground">{key}:</span> {String(value)}</div>
        ))}
      </div>
      <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !bg-primary !border-background/80" />
    </div>
  );
}

const nodeTypes = { default: NodeCard };

export function WorkflowEditor({ nodes: initialNodes, edges: initialEdges, onChange }: WorkflowEditorProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<WorkflowFlowNode>(initialNodes.length ? initialNodes : starterNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges.length ? initialEdges : starterEdges);

  const publishChange = useCallback((nextNodes: Node<WorkflowNodeData>[], nextEdges: Edge[]) => {
    onChange(nextNodes, nextEdges, toN8nPayload(nextNodes, nextEdges));
  }, [onChange]);

  useEffect(() => {
    setNodes(initialNodes.length ? initialNodes : starterNodes);
    setEdges(initialEdges.length ? initialEdges : starterEdges);
  }, [initialNodes, initialEdges, setNodes, setEdges]);

  useEffect(() => {
    publishChange(nodes, edges);
  }, [nodes, edges, publishChange]);

  const onConnect = useCallback((connection: Connection) => {
    setEdges((eds) => {
      const next = addEdge(connection, eds);
      return next;
    });
  }, [setEdges]);

  const addNode = (kind: WorkflowNodeKind) => {
    const template = nodeTemplates[kind];
    const id = `${kind}-${Date.now()}`;
    const nextNodes = [...nodes, {
      id,
      type: "default",
      position: { x: 120 + nodes.length * 90, y: 260 + (nodes.length % 3) * 35 },
      data: { label: template.label, kind, config: kind === "condition" ? { field: "message", operator: "contains", value: "" } : kind === "action" ? { type: "create_ticket", integration: "zoho" } : {} },
    }];
    setNodes(nextNodes);
    publishChange(nextNodes, edges);
  };

  const updateSelectedNode = (id: string, patch: Partial<WorkflowNodeData>) => {
    const nextNodes = nodes.map((node) => node.id === id ? { ...node, data: { ...node.data, ...patch } } : node);
    setNodes(nextNodes);
    publishChange(nextNodes, edges);
  };

  const selectedNode = useMemo(() => nodes.find((node) => node.selected) ?? nodes[0], [nodes]);

  return (
    <div className="grid lg:grid-cols-[1fr_280px] gap-4">
      <div className="h-[560px] rounded-md border border-border bg-background overflow-hidden">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          nodeTypes={nodeTypes}
          defaultEdgeOptions={{
            type: "smoothstep",
            markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
            style: { strokeWidth: 2 },
          }}
          connectionLineStyle={{ strokeWidth: 2 }}
          snapToGrid
          snapGrid={[20, 20]}
          proOptions={{ hideAttribution: true }}
          fitView
        >
          <Background gap={20} size={1.2} />
          <MiniMap
            pannable
            zoomable
            className="!bg-card !border !border-border"
            nodeColor={(node) => {
              const kind = (node.data as WorkflowNodeData | undefined)?.kind;
              if (kind === "trigger") return "hsl(var(--primary))";
              if (kind === "condition") return "hsl(var(--accent))";
              if (kind === "action") return "hsl(var(--success))";
              if (kind === "webhook") return "hsl(var(--warning))";
              return "hsl(var(--muted))";
            }}
          />
          <Controls />
          <Panel position="top-left" className="rounded-md border border-border bg-card/90 px-3 py-2 text-xs text-muted-foreground shadow-sm backdrop-blur-sm">
            Dica: arraste para conectar os nodes e use scroll para zoom.
          </Panel>
        </ReactFlow>
      </div>

      <div className="space-y-4">
        <div className="rounded-md border border-border bg-card p-3 shadow-card">
          <Label className="text-xs uppercase text-muted-foreground">Adicionar node</Label>
          <div className="grid grid-cols-2 gap-2 mt-3">
            {(Object.keys(nodeTemplates) as WorkflowNodeKind[]).map((kind) => {
              const Icon = nodeTemplates[kind].icon;
              return <Button key={kind} type="button" variant="outline" size="sm" onClick={() => addNode(kind)}><Icon className="h-3.5 w-3.5 mr-1" /> {nodeTemplates[kind].label.split(" ")[0]}</Button>;
            })}
          </div>
        </div>

        {selectedNode && (
          <div className="rounded-md border border-border bg-card p-3 shadow-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs uppercase text-muted-foreground">Configuração</Label>
              <Plus className="h-4 w-4 text-muted-foreground" />
            </div>
            <div>
              <Label>Nome do node</Label>
              <Input value={selectedNode.data.label} onChange={(e) => updateSelectedNode(selectedNode.id, { label: e.target.value })} />
            </div>
            <div>
              <Label>Tipo</Label>
              <Select value={selectedNode.data.kind} onValueChange={(v: WorkflowNodeKind) => updateSelectedNode(selectedNode.id, { kind: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="trigger">Trigger</SelectItem>
                  <SelectItem value="condition">Condição</SelectItem>
                  <SelectItem value="action">Ação</SelectItem>
                  <SelectItem value="webhook">Webhook/API</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Parâmetros JSON</Label>
              <Textarea
                className="min-h-28 font-mono text-xs"
                value={JSON.stringify(selectedNode.data.config ?? {})}
                onChange={(e) => {
                  try { updateSelectedNode(selectedNode.id, { config: JSON.parse(e.target.value || "{}") }); } catch { /* edição parcial */ }
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
