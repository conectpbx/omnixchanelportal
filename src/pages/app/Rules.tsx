import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkflowEditor, getStarterWorkflow, type WorkflowFlowNode } from "@/components/workflows/WorkflowEditor";
import { DownloadCloud, Play, Plus, RefreshCw, Trash2, Workflow, Building2, Lock } from "lucide-react";
import { useHasMinRole } from "@/hooks/useActiveOrg";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import type { Edge } from "@xyflow/react";

type MatchType = "any_keyword" | "all_keywords" | "regex";
type WorkflowRecord = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  n8n_workflow_id: string | null;
  n8n_payload: { nodes?: unknown[]; connections?: Record<string, unknown> };
  flow_nodes: WorkflowFlowNode[];
  flow_edges: Edge[];
  last_synced_at: string | null;
};
type WorkflowLog = { id: string; action: string; status: string; message: string | null; created_at: string };

type FlowState = { nodes: WorkflowFlowNode[]; edges: Edge[]; n8nPayload: { nodes: unknown[]; connections: Record<string, unknown> } };

const db = supabase as any;

export default function Rules() {
  const { organizationId, organization, role } = useActiveOrg();
  const { isSuperAdmin } = useAuth();
  const canEdit = isSuperAdmin;
  const canManage = isSuperAdmin;
  const canRun = useHasMinRole("agent");
  const [rules, setRules] = useState<any[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [logs, setLogs] = useState<WorkflowLog[]>([]);
  const [instances, setInstances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<WorkflowRecord | null>(null);
  const [matchType, setMatchType] = useState<MatchType>("any_keyword");
  const [instanceId, setInstanceId] = useState<string>("");
  const [flowState, setFlowState] = useState<FlowState>(() => getStarterWorkflow());

  const load = async () => {
    if (!organizationId) return;
    setLoading(true);
    const [r, w, l, i] = await Promise.all([
      supabase.from("automation_rules").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }),
      db.from("automation_workflows").select("*").eq("organization_id", organizationId).order("updated_at", { ascending: false }),
      db.from("automation_workflow_logs").select("id, action, status, message, created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(12),
      supabase.from("evolution_instances").select("id, name").eq("organization_id", organizationId),
    ]);
    setRules(r.data ?? []);
    setWorkflows(w.data ?? []);
    setLogs(l.data ?? []);
    setInstances(i.data ?? []);
    setLoading(false);
  };

  useEffect(() => { load(); }, [organizationId]);

  const onCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const keywords = String(fd.get("keywords") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const groups = String(fd.get("groups") ?? "").split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    const conditions = [
      ...groups.map((jid) => ({ field: "group_id", operator: "equals", value: jid })),
      ...keywords.map((word) => ({ field: "message", operator: matchType === "regex" ? "regex" : "contains", value: word })),
    ];
    const actions = [{ type: "create_ticket", integration: "zoho", subject: String(fd.get("subject") ?? "").trim() || "Mensagem WhatsApp: {sender_name}", priority: String(fd.get("priority") ?? "Medium"), departmentId: String(fd.get("dept") ?? "").trim() || null }];

    if (!keywords.length) return toast.error("Adicione ao menos uma palavra-chave");

    const { error } = await supabase.from("automation_rules").insert({
      organization_id: organizationId!, name: String(fd.get("name") ?? "").trim(), description: String(fd.get("description") ?? "").trim() || null,
      instance_id: instanceId || null, group_jids: groups, match_type: matchType, keywords, case_sensitive: fd.get("case_sensitive") === "on",
      ticket_subject_template: String(fd.get("subject") ?? "").trim() || "Mensagem WhatsApp: {sender_name}", ticket_priority: String(fd.get("priority") ?? "Medium"),
      zoho_department_id: String(fd.get("dept") ?? "").trim() || null, trigger_name: "message_received", conditions, actions,
    } as any);
    if (error) return toast.error(error.message);
    toast.success("Regra criada");
    setOpen(false); setInstanceId(""); setMatchType("any_keyword"); load();
  };

  const saveWorkflow = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!organizationId) return;
    const fd = new FormData(e.currentTarget);
    const payload = {
      organization_id: organizationId,
      name: String(fd.get("workflow_name") ?? "").trim(),
      description: String(fd.get("workflow_description") ?? "").trim() || null,
      is_active: fd.get("workflow_active") === "on",
      source_of_truth: "both_synced",
      flow_nodes: flowState.nodes,
      flow_edges: flowState.edges,
      n8n_payload: flowState.n8nPayload,
    };

    const query = editingWorkflow
      ? db.from("automation_workflows").update(payload).eq("id", editingWorkflow.id).select("id").single()
      : db.from("automation_workflows").insert(payload).select("id").single();
    const { data: savedWorkflow, error } = await query;
    if (error) return toast.error(error.message);
    await db.from("automation_workflow_logs").insert({ organization_id: organizationId, workflow_id: savedWorkflow?.id ?? editingWorkflow?.id ?? null, action: editingWorkflow ? "update" : "create", status: "success", message: "Workflow salvo no editor visual" });
    toast.success("Workflow salvo");
    setWorkflowOpen(false); setEditingWorkflow(null); load();
  };

  const openWorkflowEditor = (workflow?: WorkflowRecord) => {
    const starter = getStarterWorkflow();
    const n8nPayload = { nodes: workflow?.n8n_payload?.nodes ?? starter.n8nPayload.nodes, connections: workflow?.n8n_payload?.connections ?? starter.n8nPayload.connections };
    setEditingWorkflow(workflow ?? null);
    setFlowState({ nodes: workflow?.flow_nodes?.length ? workflow.flow_nodes : starter.nodes, edges: workflow?.flow_edges?.length ? workflow.flow_edges : starter.edges, n8nPayload });
    setWorkflowOpen(true);
  };

  const toggle = async (id: string, val: boolean) => { await supabase.from("automation_rules").update({ is_active: val }).eq("id", id); load(); };
  const remove = async (id: string) => { if (!confirm("Remover regra?")) return; await supabase.from("automation_rules").delete().eq("id", id); load(); };
  const removeWorkflow = async (id: string) => { if (!confirm("Remover workflow?")) return; await db.from("automation_workflows").delete().eq("id", id); load(); };

  const runN8n = async (workflow: WorkflowRecord, operation: "sync" | "execute" | "delete") => {
    if (!organizationId) return;
    const { error } = await supabase.functions.invoke("n8n-workflows", { body: { operation, organization_id: organizationId, workflow_id: workflow.id } });
    if (error) return toast.error(error.message);
    toast.success(operation === "sync" ? "Sincronizado com n8n" : operation === "execute" ? "Execução enviada ao n8n" : "Vínculo removido no n8n");
    load();
  };

  const importN8nWorkflows = async () => {
    if (!organizationId) return;
    const { data, error } = await supabase.functions.invoke("n8n-workflows", { body: { operation: "import", organization_id: organizationId } });
    if (error) return toast.error(error.message);
    toast.success(`${data?.imported ?? 0} workflows importados do n8n`);
    load();
  };

  const workflowJsonPreview = useMemo(() => JSON.stringify(flowState.n8nPayload, null, 2), [flowState.n8nPayload]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
            <Building2 className="h-3.5 w-3.5" />
            <span>Organização</span>
            <span className="font-medium text-foreground">{organization?.name ?? "—"}</span>
            <span>›</span>
            <Workflow className="h-3.5 w-3.5" />
            <span>Workflows</span>
            {role && <Badge variant="outline" className="ml-2 capitalize">papel: {role}</Badge>}
          </div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Regras de automação</h1>
          <p className="text-muted-foreground mt-1">Workflows visuais sincronizados com n8n e regras legadas. Acesso restrito aos membros desta organização.</p>
        </div>
        <div className="flex gap-2">
          {!canEdit && (
            <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" /> somente leitura</Badge>
          )}
          <Button variant="outline" onClick={importN8nWorkflows} disabled={!canEdit}><DownloadCloud className="mr-2 h-4 w-4" /> Importar do n8n</Button>
          <Button variant="outline" onClick={() => openWorkflowEditor()} disabled={!canEdit}><Workflow className="mr-2 h-4 w-4" /> Novo workflow</Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button disabled={!canManage}><Plus className="mr-2 h-4 w-4" /> Nova regra</Button></DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader><DialogTitle>Nova regra legada</DialogTitle><DialogDescription>Crie uma regra simples local para mensagens e tickets.</DialogDescription></DialogHeader>
              <form onSubmit={onCreate} className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div><Label>Nome</Label><Input name="name" required maxLength={80} /></div>
                  <div><Label>Instância</Label><Select value={instanceId || "__all__"} onValueChange={(v) => setInstanceId(v === "__all__" ? "" : v)}><SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger><SelectContent><SelectItem value="__all__">Todas</SelectItem>{instances.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent></Select></div>
                </div>
                <div><Label>Descrição</Label><Input name="description" maxLength={200} /></div>
                <div><Label>Grupos (JIDs, separados por vírgula ou linha) — vazio = todos</Label><Textarea name="groups" placeholder="120363xxxxxxxxx@g.us" rows={2} /></div>
                <div className="grid md:grid-cols-2 gap-4"><div><Label>Tipo de correspondência</Label><Select value={matchType} onValueChange={(v: MatchType) => setMatchType(v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="any_keyword">Qualquer palavra</SelectItem><SelectItem value="all_keywords">Todas as palavras</SelectItem><SelectItem value="regex">Regex</SelectItem></SelectContent></Select></div><div className="flex items-end gap-2"><Switch id="cs" name="case_sensitive" /><Label htmlFor="cs">Diferenciar maiúsculas/minúsculas</Label></div></div>
                <div><Label>Palavras-chave (separadas por vírgula)</Label><Input name="keywords" placeholder="urgente, suporte, problema" required /></div>
                <div className="border-t pt-4"><p className="font-medium text-sm mb-3">Ação: criar ticket no Zoho Desk</p><div className="grid md:grid-cols-2 gap-4"><div><Label>Departamento (opcional)</Label><Input name="dept" placeholder="ID do departamento Zoho" /></div><div><Label>Prioridade</Label><Select name="priority" defaultValue="Medium"><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Low">Baixa</SelectItem><SelectItem value="Medium">Média</SelectItem><SelectItem value="High">Alta</SelectItem></SelectContent></Select></div></div><div className="mt-3"><Label>Assunto do ticket (template)</Label><Input name="subject" defaultValue="WhatsApp: {sender_name}" /><p className="text-xs text-muted-foreground mt-1">Variáveis: {"{sender_name}, {group_name}, {body}"}</p></div></div>
                <DialogFooter><Button type="submit">Criar regra</Button></DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Dialog open={workflowOpen} onOpenChange={setWorkflowOpen}>
        <DialogContent className="max-w-[1180px] max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingWorkflow ? (canEdit ? "Editar workflow" : "Visualizar workflow") : "Novo workflow"}</DialogTitle><DialogDescription>{canEdit ? "Monte o fluxo visual, salve no sistema e sincronize com o n8n." : "Visualização somente leitura — edição liberada apenas para super usuário."}</DialogDescription></DialogHeader>
          <form onSubmit={saveWorkflow} className="space-y-4">
            <fieldset disabled={!canEdit} className="space-y-4 disabled:opacity-90">
              <div className="grid md:grid-cols-[1fr_1fr_auto] gap-4 items-end">
                <div><Label>Nome</Label><Input name="workflow_name" required maxLength={100} defaultValue={editingWorkflow?.name ?? "Atendimento WhatsApp → Ticket"} /></div>
                <div><Label>Descrição</Label><Input name="workflow_description" maxLength={220} defaultValue={editingWorkflow?.description ?? ""} /></div>
                <div className="flex items-center gap-2 pb-2"><Switch name="workflow_active" defaultChecked={editingWorkflow?.is_active ?? true} /><Label>Ativo</Label></div>
              </div>
              <WorkflowEditor nodes={flowState.nodes} edges={flowState.edges} onChange={(nodes, edges, n8nPayload) => setFlowState({ nodes, edges, n8nPayload })} />
              <div><Label>JSON n8n gerado</Label><Textarea readOnly value={workflowJsonPreview} rows={6} className="font-mono text-xs" /></div>
            </fieldset>
            <DialogFooter>{canEdit ? <Button type="submit">Salvar workflow</Button> : <Button type="button" variant="outline" onClick={() => setWorkflowOpen(false)}>Fechar</Button>}</DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Tabs defaultValue="workflows" className="space-y-4">
        <TabsList><TabsTrigger value="workflows">Workflows n8n</TabsTrigger><TabsTrigger value="legacy">Regras legadas</TabsTrigger><TabsTrigger value="logs">Logs</TabsTrigger></TabsList>
        <TabsContent value="workflows" className="space-y-3">
          {loading ? <p className="text-sm text-muted-foreground">Carregando...</p> : workflows.length === 0 ? <Card><CardContent className="py-12 text-center"><Workflow className="h-10 w-10 mx-auto text-muted-foreground mb-3" /><p className="text-muted-foreground">Nenhum workflow visual criado.</p></CardContent></Card> : workflows.map((workflow) => (
            <Card key={workflow.id}><CardHeader className="flex flex-row items-start justify-between gap-3"><div><CardTitle className="text-base flex items-center gap-2 flex-wrap">{workflow.name}<Badge variant={workflow.is_active ? "default" : "secondary"}>{workflow.is_active ? "ativo" : "inativo"}</Badge>{workflow.n8n_workflow_id && <Badge variant="outline">n8n #{workflow.n8n_workflow_id}</Badge>}<Badge variant="outline" className="gap-1"><Building2 className="h-3 w-3" /> {organization?.name ?? "org"}</Badge></CardTitle>{workflow.description && <p className="text-sm text-muted-foreground mt-1">{workflow.description}</p>}</div><div className="flex items-center gap-2 flex-wrap justify-end"><Button size="sm" variant="outline" onClick={() => openWorkflowEditor(workflow)}>{canEdit ? "Editar" : "Visualizar"}</Button><Button size="sm" variant="outline" onClick={() => runN8n(workflow, "sync")} disabled={!canRun}><RefreshCw className="h-4 w-4 mr-1" /> Sync</Button><Button size="sm" variant="outline" onClick={() => runN8n(workflow, "execute")} disabled={!canRun || workflow.is_active} title={workflow.is_active ? "Workflow ativo — execução automática habilitada" : undefined}><Play className="h-4 w-4 mr-1" /> Executar</Button><Button size="icon" variant="ghost" onClick={() => removeWorkflow(workflow.id)} disabled={!canManage}><Trash2 className="h-4 w-4" /></Button></div></CardHeader><CardContent className="text-sm text-muted-foreground">{workflow.flow_nodes?.length ?? 0} nodes · {workflow.flow_edges?.length ?? 0} conexões · Último sync: {workflow.last_synced_at ? new Date(workflow.last_synced_at).toLocaleString() : "pendente"}</CardContent></Card>
          ))}
        </TabsContent>
        <TabsContent value="legacy" className="space-y-3">
          {loading ? <p className="text-sm text-muted-foreground">Carregando...</p> : rules.length === 0 ? <Card><CardContent className="py-12 text-center"><Workflow className="h-10 w-10 mx-auto text-muted-foreground mb-3" /><p className="text-muted-foreground">Nenhuma regra criada.</p></CardContent></Card> : rules.map((r) => (
            <Card key={r.id}><CardHeader className="flex flex-row items-start justify-between gap-3"><div><CardTitle className="text-base flex items-center gap-2">{r.name}<Badge variant={r.is_active ? "default" : "secondary"}>{r.is_active ? "ativa" : "inativa"}</Badge></CardTitle>{r.description && <p className="text-sm text-muted-foreground mt-1">{r.description}</p>}</div><div className="flex items-center gap-2"><Switch checked={r.is_active} onCheckedChange={(v) => toggle(r.id, v)} /><Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></Button></div></CardHeader><CardContent className="text-sm text-muted-foreground space-y-1"><div><strong>Trigger:</strong> {r.trigger_name ?? "message_received"} · <strong>Condições:</strong> {(r.conditions?.length ?? 0) || r.keywords?.length || 0}</div><div><strong>Match legado:</strong> {r.match_type} · <strong>Palavras:</strong> {r.keywords?.join(", ")}</div>{r.group_jids?.length > 0 && <div><strong>Grupos:</strong> {r.group_jids.join(", ")}</div>}<div><strong>Ações:</strong> {(r.actions ?? [{ type: "create_ticket" }]).map((a: any) => a.type).join(", ")}</div></CardContent></Card>
          ))}
        </TabsContent>
        <TabsContent value="logs" className="space-y-3">
          {logs.length === 0 ? <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum log de workflow registrado.</CardContent></Card> : logs.map((log) => <Card key={log.id}><CardContent className="py-4 flex items-center justify-between gap-3"><div><p className="font-medium text-sm">{log.action} · <Badge variant={log.status === "error" ? "destructive" : "secondary"}>{log.status}</Badge></p><p className="text-sm text-muted-foreground">{log.message ?? "Sem mensagem"}</p></div><span className="text-xs text-muted-foreground whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</span></CardContent></Card>)}
        </TabsContent>
      </Tabs>
    </div>
  );
}
