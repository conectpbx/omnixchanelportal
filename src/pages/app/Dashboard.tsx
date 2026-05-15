import { useCallback, useEffect, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/edge-functions";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Activity, CheckCircle2, MessageSquare, Workflow, Ticket, AlertTriangle, Smartphone, Cloud, RefreshCw, PlayCircle, ChevronRight, XCircle, Loader2, Clock, Zap, Code2, Hash, Timer, AlertCircle, Inbox, ExternalLink } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Link } from "react-router-dom";
import { toast } from "sonner";

type EventLog = { id: string; level: string; action: string; message: string | null; created_at: string };
type InstanceRow = { id: string; name: string; instance_name: string; status: string; last_polled_at: string | null; last_seen_at: string | null; poll_interval_sec: number };
type WorkflowRow = { id: string; name: string; is_active: boolean; n8n_workflow_id: string | null; last_synced_at: string | null; updated_at: string };
type WorkflowLog = { id: string; workflow_id: string | null; action: string; status: string; message: string | null; created_at: string };
type EvolutionServerInstance = { instance_name?: string; status?: string; profile_picture_url?: string; profile_name?: string; owner?: string; integration?: string };
type N8nExecution = {
  id: string | number;
  workflowId?: string | number;
  finished?: boolean;
  status?: string;
  mode?: string;
  startedAt?: string;
  stoppedAt?: string;
  retryOf?: string | null;
  workflowData?: { name?: string };
};
type N8nExecutionDetail = N8nExecution & {
  data?: {
    resultData?: {
      runData?: Record<string, Array<{ executionTime?: number; error?: { message?: string; description?: string }; data?: { main?: Array<Array<{ json?: unknown; binary?: unknown }> | null> }; source?: Array<{ previousNode?: string } | null> | null; startTime?: number }>>;
      error?: { message?: string; description?: string; node?: { name?: string } };
      lastNodeExecuted?: string;
    };
    executionData?: unknown;
  };
  workflowData?: { name?: string; nodes?: Array<{ name?: string; type?: string }> };
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>
      <div className="text-sm">{children}</div>
    </div>
  );
}

function executionDate(execution: N8nExecution) {
  return execution.startedAt ?? execution.stoppedAt ?? null;
}

function isExecutionError(execution: N8nExecution) {
  const status = String(execution.status ?? "").toLowerCase();
  return status === "error" || status === "failed" || execution.finished === false;
}

export default function Dashboard() {
  const { organizationId, organization, role } = useActiveOrg();
  const [loading, setLoading] = useState(true);
  const [kpi, setKpi] = useState({ messages: 0, rules: 0, tickets: 0, errors: 0, workflows: 0, activeWorkflows: 0, n8nExecutions: 0, n8nErrors: 0, n8nSuccessRate: 100, pendingSync: 0, n8nTickets: 0, n8nComments: 0 });
  const [recent, setRecent] = useState<EventLog[]>([]);
  const [instances, setInstances] = useState<InstanceRow[]>([]);
  const [workflowLogs, setWorkflowLogs] = useState<WorkflowLog[]>([]);
  const [evoInstances, setEvoInstances] = useState<EvolutionServerInstance[] | null>(null);
  const [evoLoading, setEvoLoading] = useState(false);
  const [evoError, setEvoError] = useState<string | null>(null);
  const [executions, setExecutions] = useState<N8nExecution[] | null>(null);
  const [execLoading, setExecLoading] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);
  const [selectedExec, setSelectedExec] = useState<N8nExecutionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsRows, setCommentsRows] = useState<Array<{ id: string; created_at: string; message: string | null; ticket_id: string | null; zoho_ticket_number: string | null; zoho_ticket_id: string | null; subject: string | null }>>([]);
  const [ticketDetailOpen, setTicketDetailOpen] = useState(false);
  const [ticketDetailLoading, setTicketDetailLoading] = useState(false);
  const [ticketDetail, setTicketDetail] = useState<{
    ticket: { id: string; subject: string | null; status: string | null; zoho_ticket_id: string | null; zoho_ticket_number: string | null; created_at: string; updated_at: string | null; error_message: string | null } | null;
    fallback: { zoho_ticket_id: string | null; zoho_ticket_number: string | null; subject: string | null } | null;
    events: Array<{ id: string; event_type: string; actor_type: string; message: string | null; created_at: string }>;
    deskUrl: string | null;
  } | null>(null);

  const openTicketDetail = useCallback(async (row: { ticket_id: string | null; zoho_ticket_id: string | null; zoho_ticket_number: string | null; subject: string | null }) => {
    if (!organizationId) return;
    setTicketDetailOpen(true);
    setTicketDetailLoading(true);
    setTicketDetail(null);
    try {
      let ticket: { id: string; subject: string | null; status: string | null; zoho_ticket_id: string | null; zoho_ticket_number: string | null; created_at: string; updated_at: string | null; error_message: string | null } | null = null;
      if (row.ticket_id) {
        const { data } = await supabase
          .from("zoho_tickets")
          .select("id, subject, status, zoho_ticket_id, zoho_ticket_number, created_at, updated_at, error_message")
          .eq("organization_id", organizationId)
          .eq("id", row.ticket_id)
          .maybeSingle();
        ticket = (data as typeof ticket) ?? null;
      }
      let events: Array<{ id: string; event_type: string; actor_type: string; message: string | null; created_at: string }> = [];
      if (row.ticket_id) {
        const { data: ev } = await supabase
          .from("ticket_events")
          .select("id, event_type, actor_type, message, created_at")
          .eq("organization_id", organizationId)
          .eq("ticket_id", row.ticket_id)
          .order("created_at", { ascending: false })
          .limit(50);
        events = (ev ?? []) as typeof events;
      }
      const zid = ticket?.zoho_ticket_id ?? row.zoho_ticket_id;
      let deskUrl: string | null = null;
      if (zid) {
        const { data: integ } = await supabase
          .from("zoho_integrations")
          .select("data_center, org_id")
          .eq("organization_id", organizationId)
          .eq("is_active", true)
          .maybeSingle();
        const dc = (integ as { data_center?: string } | null)?.data_center ?? "com";
        deskUrl = `https://desk.zoho.${dc}/support/Tickets/details/${zid}`;
      }
      setTicketDetail({
        ticket,
        fallback: ticket ? null : { zoho_ticket_id: row.zoho_ticket_id, zoho_ticket_number: row.zoho_ticket_number, subject: row.subject },
        events,
        deskUrl,
      });
    } finally {
      setTicketDetailLoading(false);
    }
  }, [organizationId]);

  const loadN8nComments = useCallback(async () => {
    if (!organizationId) return;
    setCommentsLoading(true);
    try {
      const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
      const { data } = await supabase
        .from("ticket_events")
        .select("id, created_at, message, ticket_id, metadata")
        .eq("organization_id", organizationId)
        .eq("event_type", "n8n_commented")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(200);
      const events = (data ?? []) as Array<{ id: string; created_at: string; message: string | null; ticket_id: string | null; metadata: Record<string, unknown> | null }>;
      const ticketIds = Array.from(new Set(events.map((e) => e.ticket_id).filter((v): v is string => !!v)));
      const subjectMap = new Map<string, { subject: string | null; zoho_ticket_number: string | null; zoho_ticket_id: string | null }>();
      if (ticketIds.length > 0) {
        const { data: tk } = await supabase
          .from("zoho_tickets")
          .select("id, subject, zoho_ticket_number, zoho_ticket_id")
          .in("id", ticketIds);
        for (const t of (tk ?? []) as Array<{ id: string; subject: string | null; zoho_ticket_number: string | null; zoho_ticket_id: string | null }>) {
          subjectMap.set(t.id, { subject: t.subject, zoho_ticket_number: t.zoho_ticket_number, zoho_ticket_id: t.zoho_ticket_id });
        }
      }
      setCommentsRows(events.map((e) => {
        const fromTicket = e.ticket_id ? subjectMap.get(e.ticket_id) : null;
        const meta = (e.metadata ?? {}) as { zoho_ticket_number?: string | null; zoho_ticket_id?: string | null };
        return {
          id: e.id,
          created_at: e.created_at,
          message: e.message,
          ticket_id: e.ticket_id,
          zoho_ticket_number: fromTicket?.zoho_ticket_number ?? meta.zoho_ticket_number ?? null,
          zoho_ticket_id: fromTicket?.zoho_ticket_id ?? meta.zoho_ticket_id ?? null,
          subject: fromTicket?.subject ?? null,
        };
      }));
    } finally {
      setCommentsLoading(false);
    }
  }, [organizationId]);

  const openCommentsDrawer = () => { setCommentsOpen(true); void loadN8nComments(); };

  const loadDashboard = useCallback(async (showSpinner = false) => {
    if (!organizationId) { setLoading(false); return; }
    if (showSpinner) setLoading(true);
    const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const [m, r, t, e, recents, inst, workflows, n8nLogs, nt] = await Promise.all([
      supabase.from("evolution_messages").select("*", { count: "exact", head: true }).eq("organization_id", organizationId).gte("message_timestamp", since),
      supabase.from("automation_rules").select("*", { count: "exact", head: true }).eq("organization_id", organizationId).eq("is_active", true),
      supabase.from("zoho_tickets").select("*", { count: "exact", head: true }).eq("organization_id", organizationId).gte("created_at", since),
      supabase.from("event_logs").select("*", { count: "exact", head: true }).eq("organization_id", organizationId).in("level", ["error", "critical"]).gte("created_at", since),
      supabase.from("event_logs").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(8),
      supabase.from("evolution_instances").select("id, name, instance_name, status, last_polled_at, last_seen_at, poll_interval_sec").eq("organization_id", organizationId).order("created_at", { ascending: false }),
      supabase.from("automation_workflows").select("id, name, is_active, n8n_workflow_id, last_synced_at, updated_at").eq("organization_id", organizationId),
      supabase.from("automation_workflow_logs").select("id, workflow_id, action, status, message, created_at").eq("organization_id", organizationId).gte("created_at", since).order("created_at", { ascending: false }).limit(10),
      supabase.from("ticket_events").select("event_type").eq("organization_id", organizationId).in("event_type", ["n8n_created", "n8n_commented"]).gte("created_at", since),
    ]);
    const ticketEventRows = (nt.data ?? []) as { event_type: string }[];
    const n8nCreatedCount = ticketEventRows.filter((row) => row.event_type === "n8n_created").length;
    const n8nCommentedCount = ticketEventRows.filter((row) => row.event_type === "n8n_commented").length;
    const workflowRows = (workflows.data ?? []) as WorkflowRow[];
    const logRows = (n8nLogs.data ?? []) as WorkflowLog[];
    const n8nErrors = logRows.filter((log) => log.status === "error").length;
    const n8nSuccesses = logRows.filter((log) => log.status === "success").length;
    const n8nTotal = n8nErrors + n8nSuccesses;
    setKpi((prev) => ({
      ...prev,
      messages: m.count ?? 0,
      rules: r.count ?? 0,
      tickets: t.count ?? 0,
      errors: e.count ?? 0,
      workflows: workflowRows.length,
      activeWorkflows: workflowRows.filter((workflow) => workflow.is_active).length,
      n8nExecutions: logRows.filter((log) => log.action === "execute").length,
      n8nErrors,
      n8nSuccessRate: n8nTotal ? Math.round((n8nSuccesses / n8nTotal) * 100) : 100,
      pendingSync: workflowRows.filter((workflow) => !workflow.n8n_workflow_id || !workflow.last_synced_at || new Date(workflow.updated_at) > new Date(workflow.last_synced_at)).length,
      n8nTickets: n8nCreatedCount,
      n8nComments: n8nCommentedCount,
    }));
    setRecent(recents.data ?? []);
    setInstances(inst.data ?? []);
    setWorkflowLogs(logRows);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => {
    void loadDashboard(true);
    if (!organizationId) return;
    const ch = supabase.channel(`dash-msgs:${organizationId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "evolution_messages", filter: `organization_id=eq.${organizationId}` },
        () => setKpi((prev) => ({ ...prev, messages: prev.messages + 1 }))
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "event_logs", filter: `organization_id=eq.${organizationId}` },
        (p) => setRecent((prev) => [p.new as EventLog, ...prev].slice(0, 8))
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_events", filter: `organization_id=eq.${organizationId}` },
        () => { void loadDashboard(false); }
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [organizationId, loadDashboard]);

  

  const fetchEvolutionInstances = async () => {
    if (instances.length === 0) {
      setEvoError("Cadastre ao menos uma instância em /app/instances para usar as credenciais da Evolution.");
      return;
    }
    setEvoLoading(true);
    setEvoError(null);
    try {
      const data = await invokeEdgeFunction<{ ok?: boolean; error?: string; items?: EvolutionServerInstance[] }>("evolution-proxy", {
        body: { instance_id: instances[0].id, action: "fetchInstances" },
      });
      if (!data?.ok) throw new Error(data?.error ?? "Falha ao consultar Evolution");
      setEvoInstances(data.items ?? []);
    } catch (e: unknown) {
      setEvoError(e instanceof Error ? e.message : "Erro ao buscar instâncias");
      toast.error("Falha ao consultar Evolution API");
    } finally {
      setEvoLoading(false);
    }
  };

  // Auto-load once we have at least one configured instance
  useEffect(() => {
    if (instances.length > 0 && evoInstances === null && !evoLoading) {
      fetchEvolutionInstances();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instances.length]);

  const fetchExecutions = async () => {
    if (!organizationId) return;
    setExecLoading(true);
    setExecError(null);
    try {
      const data = await invokeEdgeFunction<{ ok?: boolean; error?: string; executions?: N8nExecution[] }>("n8n-workflows", {
        body: { operation: "executions", organization_id: organizationId, limit: 25 },
      });
      if (!data?.ok) throw new Error(data?.error ?? "Falha ao consultar execuções");
      const rows = data.executions ?? [];
      setExecutions(rows);
      const since = Date.now() - 7 * 24 * 3600 * 1000;
      const recentRows = rows.filter((execution) => {
        const date = executionDate(execution);
        return date ? new Date(date).getTime() >= since : true;
      });
      if (recentRows.length > 0) {
        const errors = recentRows.filter(isExecutionError).length;
        setKpi((prev) => ({
          ...prev,
          n8nExecutions: recentRows.length,
          n8nErrors: errors,
          n8nSuccessRate: Math.round(((recentRows.length - errors) / recentRows.length) * 100),
        }));
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao buscar execuções";
      if (/n8n_not_configured/i.test(msg)) {
        setExecError("n8n_not_configured");
      } else if (/forbidden/i.test(msg)) {
        setExecError("forbidden");
      } else {
        setExecError(msg);
      }
      setExecutions([]);
    } finally {
      setExecLoading(false);
    }
  };

  const openExecutionDetail = async (executionId: string | number) => {
    if (!organizationId) return;
    setDetailLoading(true);
    setSelectedExec({ id: executionId } as N8nExecutionDetail);
    try {
      const data = await invokeEdgeFunction<{ ok?: boolean; error?: string; execution?: N8nExecutionDetail }>("n8n-workflows", {
        body: { operation: "execution_detail", organization_id: organizationId, execution_id: String(executionId) },
      });
      if (!data?.ok || !data.execution) throw new Error(data?.error ?? "Detalhes indisponíveis");
      setSelectedExec(data.execution);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Erro ao buscar detalhes");
      setSelectedExec(null);
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (organizationId && executions === null && !execLoading) {
      fetchExecutions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId]);

  useAutoRefresh(() => { void loadDashboard(false); void fetchExecutions(); }, 30000, !!organizationId);

  if (!organizationId) {
    return <EmptyOrg />;
  }

  return (
    <div className="space-y-8 animate-fade-up">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground mt-1">
          {organization?.name} · papel: <span className="capitalize">{role}</span>
        </p>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard icon={MessageSquare} label="Mensagens (7d)" value={kpi.messages} loading={loading} />
        <KpiCard icon={Workflow} label="Workflows n8n ativos" value={`${kpi.activeWorkflows}/${kpi.workflows}`} loading={loading} />
        <KpiCard icon={Ticket} label="Tickets criados (7d)" value={kpi.tickets} loading={loading} />
        <KpiCard icon={AlertTriangle} label="Erros n8n (7d)" value={kpi.n8nErrors} loading={loading} variant={kpi.n8nErrors > 0 ? "warning" : "default"} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <KpiCard icon={CheckCircle2} label="Sucesso n8n (7d)" value={`${kpi.n8nSuccessRate}%`} loading={loading} />
        <KpiCard icon={Activity} label="Execuções n8n (7d)" value={kpi.n8nExecutions} loading={loading} />
        <KpiCard icon={RefreshCw} label="Sync pendente" value={kpi.pendingSync} loading={loading} variant={kpi.pendingSync > 0 ? "warning" : "default"} />
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <KpiCard icon={Ticket} label="Tickets criados via n8n (7d)" value={kpi.n8nTickets} loading={loading} />
        <KpiCard icon={MessageSquare} label="Tickets comentados via n8n (7d)" value={kpi.n8nComments} loading={loading} onClick={openCommentsDrawer} />
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2"><Workflow className="h-4 w-4" /> Saúde dos workflows n8n</CardTitle>
          <Link to="/app/rules" className="text-xs text-primary hover:underline">Gerenciar →</Link>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : workflowLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem atividade n8n registrada nos últimos 7 dias.</p>
          ) : (
            <ul className="divide-y">
              {workflowLogs.slice(0, 6).map((log) => (
                <li key={log.id} className="py-3 flex items-start gap-3">
                  <span className={`mt-1 h-2.5 w-2.5 rounded-full ${log.status === "error" ? "bg-destructive" : log.status === "warning" ? "bg-warning" : "bg-success"}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium capitalize">{log.action}</div>
                    <div className="text-xs text-muted-foreground truncate">{log.message ?? "Operação registrada no n8n"}</div>
                  </div>
                  <Badge variant={log.status === "error" ? "destructive" : "secondary"}>{log.status}</Badge>
                  <div className="text-xs text-muted-foreground whitespace-nowrap">{new Date(log.created_at).toLocaleString("pt-BR")}</div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><PlayCircle className="h-4 w-4" /> Executions n8n · detalhes</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">Últimas execuções dos workflows direto do n8n. Clique em uma linha para ver detalhes.</p>
          </div>
          <Button size="sm" variant="outline" onClick={fetchExecutions} disabled={execLoading}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${execLoading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </CardHeader>
        <CardContent>
          {execLoading && executions === null ? (
            <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
          ) : execError === "n8n_not_configured" ? (
            <div className="flex flex-col items-start gap-2 py-2">
              <p className="text-sm text-muted-foreground">Esta organização ainda não tem credenciais do n8n configuradas.</p>
              <Button asChild size="sm" variant="outline"><Link to="/app/n8n">Configurar integração n8n</Link></Button>
            </div>
          ) : execError === "forbidden" ? (
            <p className="text-sm text-muted-foreground">Você não tem permissão para visualizar execuções do n8n nesta organização.</p>
          ) : execError ? (
            <p className="text-sm text-destructive">{execError}</p>
          ) : !executions || executions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma execução encontrada no n8n.</p>
          ) : (
            <ul className="divide-y">
              {executions.slice(0, 10).map((exec) => {
                const status = exec.status ?? (exec.finished ? "success" : "running");
                const isError = status === "error" || status === "failed" || status === "crashed";
                const isRunning = status === "running" || status === "new" || status === "waiting";
                const start = exec.startedAt ? new Date(exec.startedAt) : null;
                const stop = exec.stoppedAt ? new Date(exec.stoppedAt) : null;
                const duration = start && stop ? Math.max(0, stop.getTime() - start.getTime()) : null;
                return (
                  <li
                    key={String(exec.id)}
                    className="py-3 flex items-center gap-3 cursor-pointer hover:bg-muted/40 -mx-2 px-2 rounded transition-colors"
                    onClick={() => openExecutionDetail(exec.id)}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${isError ? "bg-destructive" : isRunning ? "bg-warning animate-pulse" : "bg-success"}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">
                        #{exec.id} · {exec.workflowData?.name ?? `Workflow ${exec.workflowId ?? ""}`}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {exec.mode ?? "manual"}
                        {start && <> · {start.toLocaleString("pt-BR")}</>}
                        {duration !== null && <> · {(duration / 1000).toFixed(2)}s</>}
                        {exec.retryOf && <> · retry de #{exec.retryOf}</>}
                      </div>
                    </div>
                    <Badge variant={isError ? "destructive" : isRunning ? "secondary" : "default"}>{status}</Badge>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2"><Smartphone className="h-4 w-4" /> Instâncias Evolution</CardTitle>
          <Link to="/app/instances" className="text-xs text-primary hover:underline">Gerenciar →</Link>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
          ) : instances.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma instância configurada. <Link to="/app/instances" className="text-primary hover:underline">Adicionar a primeira</Link>.</p>
          ) : (
            <ul className="divide-y">
              {instances.map((it) => (
                <li key={it.id} className="py-3 flex items-center gap-3">
                  <span className={`h-2.5 w-2.5 rounded-full ${
                    it.status === "connected" ? "bg-success" :
                    it.status === "connecting" ? "bg-warning" : "bg-muted-foreground/40"
                  }`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{it.name}</div>
                    <div className="text-xs text-muted-foreground truncate">
                      {it.instance_name} · polling {it.poll_interval_sec}s
                      {it.last_polled_at && <> · último: {new Date(it.last_polled_at).toLocaleTimeString("pt-BR")}</>}
                    </div>
                  </div>
                  <Badge variant={it.status === "connected" ? "default" : it.status === "connecting" ? "secondary" : "outline"}>
                    {it.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2"><Cloud className="h-4 w-4" /> Evolution API · instâncias no servidor</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">
              Lista todas as instâncias existentes diretamente na Evolution API (usando as credenciais da primeira instância configurada).
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={fetchEvolutionInstances} disabled={evoLoading || instances.length === 0}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${evoLoading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </CardHeader>
        <CardContent>
          {instances.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma instância configurada. <Link to="/app/instances" className="text-primary hover:underline">Configure ao menos uma</Link> para listar o servidor Evolution.
            </p>
          ) : evoLoading && evoInstances === null ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
          ) : evoError ? (
            <p className="text-sm text-destructive">{evoError}</p>
          ) : !evoInstances || evoInstances.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma instância encontrada no servidor Evolution.</p>
          ) : (
            <ul className="divide-y">
              {evoInstances.map((it, idx) => {
                const linked = instances.some((i) => i.instance_name === it.instance_name);
                const stateNorm = String(it.status ?? "").toLowerCase();
                const isOpen = stateNorm === "open" || stateNorm === "connected";
                const isConnecting = stateNorm === "connecting";
                return (
                  <li key={`${it.instance_name}-${idx}`} className="py-3 flex items-center gap-3">
                    {it.profile_picture_url ? (
                      <img src={it.profile_picture_url} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <div className="h-8 w-8 rounded-full bg-muted grid place-items-center">
                        <Smartphone className="h-4 w-4 text-muted-foreground" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">
                        {it.profile_name || it.instance_name}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        {it.instance_name}
                        {it.owner && <> · {it.owner}</>}
                        {it.integration && <> · {it.integration}</>}
                      </div>
                    </div>
                    {linked ? (
                      <Badge variant="outline" className="text-xs">vinculada</Badge>
                    ) : (
                      <Badge variant="secondary" className="text-xs">não vinculada</Badge>
                    )}
                    <Badge variant={isOpen ? "default" : isConnecting ? "secondary" : "outline"}>
                      {it.status ?? "unknown"}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Atividade recente</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum evento registrado ainda.</p>
          ) : (
            <ul className="divide-y">
              {recent.map((e) => (
                <li key={e.id} className="py-3 flex items-start gap-3">
                  <span className={`mt-1 h-2 w-2 rounded-full ${
                    e.level === "error" || e.level === "critical" ? "bg-destructive" :
                    e.level === "warning" ? "bg-warning" : "bg-success"
                  }`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium">{e.action}</div>
                    <div className="text-xs text-muted-foreground truncate">{e.message}</div>
                  </div>
                  <div className="text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(e.created_at).toLocaleString("pt-BR")}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!selectedExec} onOpenChange={(open) => !open && setSelectedExec(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-0">
          {detailLoading ? (
            <div className="flex items-center justify-center py-20 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" /> Carregando detalhes...
            </div>
          ) : selectedExec ? (
            <ExecutionDetailView execution={selectedExec} />
          ) : null}
        </DialogContent>
      </Dialog>

      <Sheet open={commentsOpen} onOpenChange={setCommentsOpen}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2"><MessageSquare className="h-4 w-4" /> Tickets comentados via n8n</SheetTitle>
            <SheetDescription>Eventos n8n_commented dos últimos 7 dias.</SheetDescription>
          </SheetHeader>
          <div className="mt-5">
            {commentsLoading ? (
              <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
            ) : commentsRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum comentário registrado nos últimos 7 dias.</p>
            ) : (
              <ul className="divide-y">
                {commentsRows.map((row) => {
                  const ticketLabel = row.zoho_ticket_number ? `#${row.zoho_ticket_number}` : row.zoho_ticket_id ? `Zoho ${row.zoho_ticket_id}` : row.ticket_id ? `Ticket ${row.ticket_id.slice(0, 8)}` : "Ticket sem referência";
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => openTicketDetail(row)}
                        className="w-full text-left py-3 flex items-start gap-3 rounded-md hover:bg-muted/50 px-2 -mx-2 transition-colors group"
                      >
                        <span className="mt-1.5 h-2 w-2 rounded-full bg-success shrink-0" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate flex items-center gap-1.5">{ticketLabel}<ChevronRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" /></div>
                          {row.subject && <div className="text-xs text-muted-foreground truncate">{row.subject}</div>}
                          {row.message && <div className="text-xs text-muted-foreground truncate mt-0.5">{row.message}</div>}
                        </div>
                        <div className="text-xs text-muted-foreground whitespace-nowrap shrink-0">{new Date(row.created_at).toLocaleString("pt-BR")}</div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={ticketDetailOpen} onOpenChange={setTicketDetailOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Ticket className="h-4 w-4" />
              {ticketDetail?.ticket?.zoho_ticket_number
                ? `#${ticketDetail.ticket.zoho_ticket_number}`
                : ticketDetail?.fallback?.zoho_ticket_number
                  ? `#${ticketDetail.fallback.zoho_ticket_number}`
                  : "Detalhes do ticket"}
            </DialogTitle>
            <DialogDescription>
              {ticketDetail?.ticket?.subject ?? ticketDetail?.fallback?.subject ?? "Informações do ticket Zoho e histórico de eventos."}
            </DialogDescription>
          </DialogHeader>
          {ticketDetailLoading ? (
            <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
          ) : ticketDetail ? (
            <div className="space-y-5">
              {ticketDetail.ticket ? (
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <Field label="Status"><Badge variant={ticketDetail.ticket.status === "created" ? "default" : ticketDetail.ticket.status === "failed" ? "destructive" : "secondary"}>{ticketDetail.ticket.status ?? "—"}</Badge></Field>
                  <Field label="Número Zoho">{ticketDetail.ticket.zoho_ticket_number ?? "—"}</Field>
                  <Field label="ID Zoho"><span className="font-mono text-xs">{ticketDetail.ticket.zoho_ticket_id ?? "—"}</span></Field>
                  <Field label="ID interno"><span className="font-mono text-xs">{ticketDetail.ticket.id.slice(0, 8)}…</span></Field>
                  <Field label="Criado">{new Date(ticketDetail.ticket.created_at).toLocaleString("pt-BR")}</Field>
                  <Field label="Atualizado">{ticketDetail.ticket.updated_at ? new Date(ticketDetail.ticket.updated_at).toLocaleString("pt-BR") : "—"}</Field>
                  {ticketDetail.ticket.error_message && (
                    <div className="col-span-2 text-xs p-2 rounded-md bg-destructive/10 text-destructive">{ticketDetail.ticket.error_message}</div>
                  )}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground p-3 rounded-md border border-dashed">
                  Este evento não está vinculado a um ticket interno. Referência Zoho:{" "}
                  <span className="font-mono">{ticketDetail.fallback?.zoho_ticket_number ?? ticketDetail.fallback?.zoho_ticket_id ?? "—"}</span>
                </div>
              )}

              {ticketDetail.deskUrl && (
                <div>
                  <a href={ticketDetail.deskUrl} target="_blank" rel="noreferrer">
                    <Button variant="outline" size="sm" className="gap-2">
                      <ExternalLink className="h-3.5 w-3.5" /> Abrir no Zoho Desk
                    </Button>
                  </a>
                </div>
              )}

              <div>
                <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2">Histórico de eventos</div>
                {ticketDetail.events.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Sem eventos registrados.</p>
                ) : (
                  <ul className="divide-y border rounded-md">
                    {ticketDetail.events.map((ev) => (
                      <li key={ev.id} className="p-3 flex items-start gap-3">
                        <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${ev.event_type === "n8n_commented" ? "bg-success" : ev.event_type === "n8n_created" ? "bg-primary" : "bg-muted-foreground"}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className="text-[10px]">{ev.event_type}</Badge>
                            <span className="text-[10px] text-muted-foreground uppercase">{ev.actor_type}</span>
                          </div>
                          {ev.message && <div className="text-xs text-muted-foreground mt-1 break-words">{ev.message}</div>}
                        </div>
                        <div className="text-[11px] text-muted-foreground whitespace-nowrap">{new Date(ev.created_at).toLocaleString("pt-BR")}</div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ExecutionDetailView({ execution }: { execution: N8nExecutionDetail }) {
  const [expandedNode, setExpandedNode] = useState<string | null>(null);
  const status = execution.status ?? (execution.finished ? "success" : "running");
  const isError = status === "error" || status === "failed" || status === "crashed";
  const isRunning = status === "running" || status === "new" || status === "waiting";
  const isSuccess = !isError && !isRunning;

  const start = execution.startedAt ? new Date(execution.startedAt) : null;
  const stop = execution.stoppedAt ? new Date(execution.stoppedAt) : null;
  const durationMs = start && stop ? Math.max(0, stop.getTime() - start.getTime()) : null;

  const runData = execution.data?.resultData?.runData ?? {};
  const errorInfo = execution.data?.resultData?.error;
  const lastNode = execution.data?.resultData?.lastNodeExecuted;
  const nodeTypeByName = new Map<string, string>(
    (execution.workflowData?.nodes ?? []).map((n) => [String(n.name ?? ""), String(n.type ?? "")]),
  );
  const nodeRuns = Object.entries(runData).map(([name, runs]) => {
    const run = Array.isArray(runs) ? runs[0] : undefined;
    const outputItems = run?.data?.main?.[0] ?? [];
    const itemsCount = Array.isArray(outputItems) ? outputItems.length : 0;
    const firstItem = Array.isArray(outputItems) && outputItems[0] ? outputItems[0]?.json : undefined;
    const previousNode = run?.source?.[0]?.previousNode;
    return {
      name,
      type: nodeTypeByName.get(name) ?? "",
      executionTime: run?.executionTime ?? 0,
      error: run?.error,
      hasData: !!run?.data,
      itemsCount,
      firstItem,
      output: run?.data?.main ?? null,
      previousNode,
    };
  });



  const nodeRunByName = new Map(nodeRuns.map((node) => [node.name, node]));
  const totalNodes = execution.workflowData?.nodes?.length ?? nodeRuns.length;
  const errorCount = nodeRuns.filter((n) => n.error).length;
  const successCount = nodeRuns.length - errorCount;

  const headerBg = isError
    ? "bg-destructive/10 border-destructive/30"
    : isRunning
      ? "bg-warning/10 border-warning/30"
      : "bg-success/10 border-success/30";
  const headerIcon = isError ? XCircle : isRunning ? Loader2 : CheckCircle2;
  const HeaderIcon = headerIcon;
  const headerColor = isError ? "text-destructive" : isRunning ? "text-warning" : "text-success";
  const statusLabel = isError ? "Falhou" : isRunning ? "Em execução" : "Concluído com sucesso";
  const statusHint = isError
    ? "A automação encontrou um problema e não terminou. Veja abaixo qual etapa falhou."
    : isRunning
      ? "A automação ainda está rodando no n8n."
      : "A automação rodou do início ao fim sem erros.";

  return (
    <>
      <DialogHeader className={`px-6 pt-6 pb-5 border-b ${headerBg}`}>
        <div className="flex items-start gap-4">
          <div className={`h-12 w-12 rounded-full bg-background grid place-items-center ${headerColor} shrink-0`}>
            <HeaderIcon className={`h-6 w-6 ${isRunning ? "animate-spin" : ""}`} />
          </div>
          <div className="flex-1 min-w-0">
            <DialogTitle className="text-lg flex items-center gap-2 flex-wrap">
              {statusLabel}
              <Badge variant="outline" className="font-mono text-xs">#{execution.id}</Badge>
            </DialogTitle>
            <DialogDescription className="mt-1 text-sm">
              {statusHint}
            </DialogDescription>
            <div className="text-sm font-medium text-foreground mt-2 truncate">
              {execution.workflowData?.name ?? `Workflow ${execution.workflowId ?? ""}`}
            </div>
          </div>
        </div>
      </DialogHeader>

      <div className="px-6 py-5 space-y-5">
        {/* Resumo amigável em cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <SummaryCard icon={Timer} label="Duração" value={durationMs !== null ? formatDuration(durationMs) : "—"} />
          <SummaryCard icon={Clock} label="Início" value={start ? start.toLocaleTimeString("pt-BR") : "—"} hint={start ? start.toLocaleDateString("pt-BR") : undefined} />
          <SummaryCard icon={Zap} label="Disparado por" value={friendlyMode(execution.mode)} />
          <SummaryCard icon={Hash} label="Etapas" value={`${successCount}/${totalNodes || "?"}`} hint={errorCount > 0 ? `${errorCount} com erro` : "todas ok"} hintTone={errorCount > 0 ? "destructive" : "success"} />
        </div>

        {/* Erro destacado se houver */}
        {isError && (errorInfo || nodeRuns.find((n) => n.error)) && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-destructive">O que deu errado</div>
                {(() => {
                  const failedNode = nodeRuns.find((n) => n.error);
                  const msg = errorInfo?.message ?? failedNode?.error?.message ?? "Erro não detalhado pelo n8n.";
                  const desc = errorInfo?.description ?? failedNode?.error?.description;
                  const nodeName = errorInfo?.node?.name ?? failedNode?.name ?? lastNode;
                  return (
                    <>
                      {nodeName && (
                        <div className="text-xs text-muted-foreground mt-1">
                          Etapa: <span className="font-medium text-foreground">{nodeName}</span>
                        </div>
                      )}
                      <div className="text-sm mt-2 text-foreground">{msg}</div>
                      {desc && desc !== msg && (
                        <div className="text-xs text-muted-foreground mt-1">{desc}</div>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        {/* Etapas executadas */}
        {nodeRuns.length > 0 && (
          <div>
            <div className="text-sm font-semibold mb-1 flex items-center gap-2">
              <Workflow className="h-4 w-4" /> O que aconteceu, passo a passo
            </div>
            <p className="text-xs text-muted-foreground mb-2">
              Cada linha é uma ação que a automação executou. Clique para ver o que ela recebeu e o que produziu.
            </p>
            <ul className="rounded-lg border divide-y bg-card overflow-hidden">
              {nodeRuns.map((node, idx) => {
                const failed = !!node.error;
                const isOpen = expandedNode === `${node.name}-${idx}`;
                const summary = describeNode(node, idx);
                const countLabel = node.itemsCount === 0
                  ? "sem resultado"
                  : `${node.itemsCount} ${node.itemsCount === 1 ? "resultado" : "resultados"}`;
                return (
                  <li key={`${node.name}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => setExpandedNode(isOpen ? null : `${node.name}-${idx}`)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/40 transition-colors"
                      aria-expanded={isOpen}
                    >
                      <div className="h-6 w-6 rounded-full grid place-items-center bg-muted text-xs font-semibold shrink-0 tabular-nums">
                        {idx + 1}
                      </div>
                      <div className={`h-6 w-6 rounded-full grid place-items-center text-xs font-semibold shrink-0 ${
                        failed ? "bg-destructive/15 text-destructive" : "bg-success/15 text-success"
                      }`}>
                        {failed ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate flex items-center gap-2">
                          {node.name}
                          <Badge variant="secondary" className="text-[10px] font-normal">{countLabel}</Badge>
                        </div>
                        <div className="text-xs text-muted-foreground truncate">{summary}</div>
                      </div>
                      {node.executionTime > 0 && (
                        <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatDuration(node.executionTime)}
                        </span>
                      )}
                      <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-90" : ""}`} />
                    </button>
                    {isOpen && (
                      <div className="px-3 pb-4 pt-1 bg-muted/20 border-t space-y-3">
                        <div className="grid sm:grid-cols-2 gap-3 text-xs">
                          <InfoTile label="O que esta etapa faz" value={prettyNodeType(node.type)} />
                          <InfoTile label="Veio de" value={node.previousNode ?? (idx === 0 ? "Início da automação" : "—")} />
                        </div>

                        <div>
                          <div className="text-xs font-semibold mb-1.5 flex items-center gap-1.5">
                            <Inbox className="h-3.5 w-3.5 text-primary" /> O que esta etapa recebeu
                          </div>
                          {node.previousNode ? (
                            (() => {
                              const sourceNode = nodeRunByName.get(node.previousNode);
                              if (!sourceNode) {
                                return (
                                  <div className="text-xs text-muted-foreground px-3 py-3 rounded-md border bg-background">
                                    Recebeu dados da etapa <span className="font-medium text-foreground">{node.previousNode}</span>.
                                  </div>
                                );
                              }

                              return (
                                <>
                                  <div className="text-xs text-muted-foreground mb-1.5">
                                    Entrada vinda da etapa <span className="font-semibold text-foreground">{node.previousNode}</span> com{' '}
                                    <span className="font-semibold text-foreground">{sourceNode.itemsCount}</span>{' '}
                                    {sourceNode.itemsCount === 1 ? "resultado" : "resultados"}.
                                  </div>
                                  <FieldsView value={sourceNode.firstItem} />
                                </>
                              );
                            })()
                          ) : (
                            <div className="text-xs text-muted-foreground italic px-3 py-3 rounded-md border bg-background">
                              Esta etapa foi o início do fluxo e não recebeu dados de uma etapa anterior.
                            </div>
                          )}
                        </div>

                        {failed && node.error?.message && (
                          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs">
                            <div className="font-semibold text-destructive flex items-center gap-1.5">
                              <AlertCircle className="h-3.5 w-3.5" /> O que deu errado aqui
                            </div>
                            <div className="mt-1 text-foreground">{friendlyError(node.error.message)}</div>
                            {node.error.description && node.error.description !== node.error.message && (
                              <div className="mt-1 text-muted-foreground">{node.error.description}</div>
                            )}
                          </div>
                        )}

                        <div>
                          <div className="text-xs font-semibold mb-1.5 flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5 text-success" /> O que esta etapa entregou
                          </div>
                          {node.itemsCount === 0 ? (
                            <div className="text-xs text-muted-foreground italic px-3 py-3 rounded-md border bg-background">
                              Esta etapa só executou uma ação — não passou informação para a próxima.
                            </div>
                          ) : (
                            <>
                              <div className="text-xs text-muted-foreground mb-1.5">
                                Encontrou <span className="font-semibold text-foreground">{node.itemsCount}</span> {node.itemsCount === 1 ? "resultado" : "resultados"} e enviou para a próxima etapa. Veja o conteúdo:
                              </div>
                              <FieldsView value={node.firstItem} />
                              <Collapsible>
                                <CollapsibleTrigger asChild>
                                  <button className="mt-2 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
                                    <Code2 className="h-3 w-3" /> Ver dados completos (para técnicos)
                                  </button>
                                </CollapsibleTrigger>
                                <CollapsibleContent>
                                  <pre className="mt-2 bg-background border rounded p-2 text-[11px] overflow-auto max-h-64 font-mono">
                                    {JSON.stringify(node.output, null, 2)}
                                  </pre>
                                </CollapsibleContent>
                              </Collapsible>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Detalhes técnicos colapsados */}
        <Collapsible>
          <CollapsibleTrigger asChild>
            <button className="w-full flex items-center justify-between rounded-lg border bg-muted/30 hover:bg-muted/50 transition-colors px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2 font-medium">
                <Code2 className="h-4 w-4" /> Detalhes técnicos (avançado)
              </span>
              <ChevronRight className="h-4 w-4 transition-transform data-[state=open]:rotate-90" />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3 text-sm rounded-lg border p-3 bg-muted/20">
              <DetailRow label="Execution ID" value={<span className="font-mono">{String(execution.id)}</span>} />
              <DetailRow label="Workflow ID" value={<span className="font-mono">{String(execution.workflowId ?? "—")}</span>} />
              <DetailRow label="Modo" value={execution.mode ?? "—"} />
              <DetailRow label="Retry de" value={execution.retryOf ? `#${execution.retryOf}` : "—"} />
              <DetailRow label="Início (ISO)" value={<span className="font-mono text-xs">{execution.startedAt ?? "—"}</span>} />
              <DetailRow label="Fim (ISO)" value={<span className="font-mono text-xs">{execution.stoppedAt ?? "—"}</span>} />
            </div>
            {execution.data ? (
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Payload bruto (JSON)</div>
                <pre className="bg-muted/40 border rounded p-3 text-xs overflow-auto max-h-80 font-mono">
                  {JSON.stringify(execution.data, null, 2)}
                </pre>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <XCircle className="h-4 w-4" /> Sem payload detalhado disponível.
              </p>
            )}
          </CollapsibleContent>
        </Collapsible>
      </div>
    </>
  );
}

function SummaryCard({ icon: Icon, label, value, hint, hintTone = "muted" }: { icon: LucideIcon; label: string; value: string; hint?: string; hintTone?: "muted" | "destructive" | "success" }) {
  const hintColor = hintTone === "destructive" ? "text-destructive" : hintTone === "success" ? "text-success" : "text-muted-foreground";
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-1">
        <Icon className="h-3.5 w-3.5" />
        <span className="uppercase tracking-wider">{label}</span>
      </div>
      <div className="text-sm font-semibold truncate">{value}</div>
      {hint && <div className={`text-xs mt-0.5 truncate ${hintColor}`}>{hint}</div>}
    </div>
  );
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`;
  const min = Math.floor(ms / 60_000);
  const sec = Math.round((ms % 60_000) / 1000);
  return `${min}m ${sec}s`;
}

function friendlyMode(mode?: string): string {
  switch (mode) {
    case "manual": return "Manual";
    case "trigger": return "Gatilho";
    case "webhook": return "Webhook";
    case "cli": return "CLI";
    case "retry": return "Retentativa";
    case "schedule": return "Agendamento";
    case "internal": return "Interno";
    case "error": return "Erro";
    default: return mode ?? "—";
  }
}

function InfoTile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-md border bg-background p-2.5">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="text-xs font-medium mt-0.5 truncate">{value}</div>
    </div>
  );
}

function prettyNodeType(type: string): string {
  if (!type) return "Etapa da automação";
  const last = type.split(".").pop() ?? type;
  const map: Record<string, string> = {
    webhook: "Recebe uma chamada externa",
    httpRequest: "Consulta um sistema externo",
    if: "Verifica uma condição",
    switch: "Escolhe entre vários caminhos",
    set: "Prepara informações",
    code: "Executa um cálculo personalizado",
    function: "Executa um cálculo personalizado",
    merge: "Junta informações de fontes diferentes",
    splitInBatches: "Processa em pequenos grupos",
    manualTrigger: "Iniciada manualmente",
    scheduleTrigger: "Iniciada por horário programado",
    emailSend: "Envia um e-mail",
    respondToWebhook: "Responde para quem chamou",
    googleSheets: "Lê ou escreve em planilha do Google",
    postgres: "Consulta o banco de dados",
    mysql: "Consulta o banco de dados",
    slack: "Envia mensagem no Slack",
    telegram: "Envia mensagem no Telegram",
    whatsapp: "Envia mensagem no WhatsApp",
    openAi: "Pergunta para uma IA",
    wait: "Espera um tempo",
    filter: "Filtra os resultados",
  };
  return map[last] ?? "Etapa da automação";
}

function describeNode(
  node: { name: string; type: string; itemsCount: number; error?: { message?: string } | undefined; executionTime: number },
  idx: number,
): string {
  if (node.error) return "Esta etapa falhou — clique para entender o motivo";
  if (node.itemsCount === 0) return "Executou uma ação, sem retornar informações";
  if (idx === 0) return `Iniciou a automação com ${node.itemsCount} ${node.itemsCount === 1 ? "informação" : "informações"}`;
  return `Entregou ${node.itemsCount} ${node.itemsCount === 1 ? "resultado" : "resultados"} para a próxima etapa`;
}

function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("timeout")) return "A etapa demorou demais para responder e foi interrompida.";
  if (m.includes("econnrefused") || m.includes("connection refused")) return "Não foi possível se conectar ao serviço externo.";
  if (m.includes("enotfound") || m.includes("getaddrinfo")) return "O endereço do serviço externo não foi encontrado.";
  if (m.includes("401") || m.includes("unauthorized")) return "As credenciais foram recusadas pelo serviço externo.";
  if (m.includes("403") || m.includes("forbidden")) return "O acesso a este serviço foi negado.";
  if (m.includes("404") || m.includes("not found")) return "O recurso solicitado não foi encontrado.";
  if (m.includes("500") || m.includes("internal server")) return "O serviço externo apresentou um erro interno.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas chamadas em pouco tempo — limite atingido.";
  return message;
}

const FIELD_LABELS: Record<string, string> = {
  id: "Identificador",
  name: "Nome",
  email: "E-mail",
  phone: "Telefone",
  message: "Mensagem",
  text: "Texto",
  body: "Conteúdo",
  status: "Situação",
  createdAt: "Criado em",
  updatedAt: "Atualizado em",
  created_at: "Criado em",
  updated_at: "Atualizado em",
  url: "Endereço",
  subject: "Assunto",
  to: "Para",
  from: "De",
  ticket_id: "Ticket",
  ticketId: "Ticket",
  contact: "Contato",
  instance: "Instância",
};

function prettyFieldName(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  return key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

function flattenFields(value: unknown, prefix = "", out: Array<{ path: string; label: string; value: unknown }> = [], depth = 0): Array<{ path: string; label: string; value: unknown }> {
  if (depth > 3) return out;
  if (value === null || value === undefined) return out;
  if (typeof value !== "object") {
    out.push({ path: prefix || "valor", label: prefix ? prettyFieldName(prefix.split(".").pop()!) : "Valor", value });
    return out;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      out.push({ path: prefix || "lista", label: prettyFieldName(prefix.split(".").pop() || "lista"), value: "(lista vazia)" });
      return out;
    }
    // Show summary + first item's fields
    out.push({ path: prefix || "lista", label: prettyFieldName(prefix.split(".").pop() || "lista"), value: `${value.length} ${value.length === 1 ? "item" : "itens"}` });
    if (typeof value[0] === "object" && value[0] !== null) {
      flattenFields(value[0], prefix ? `${prefix}[0]` : "item", out, depth + 1);
    }
    return out;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0 && depth < 2) {
      flattenFields(v, path, out, depth + 1);
    } else {
      out.push({ path, label: prettyFieldName(k), value: v });
    }
  }
  return out;
}

function FieldsView({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return <div className="text-xs text-muted-foreground italic px-3 py-3 rounded-md border bg-background">Sem informações para mostrar.</div>;
  }
  if (typeof value !== "object") {
    return (
      <div className="rounded-md border bg-background overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-muted/40">
            <tr>
              <th className="text-left font-medium text-muted-foreground px-3 py-2 w-1/3">Campo</th>
              <th className="text-left font-medium text-muted-foreground px-3 py-2">Valor</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t">
              <td className="px-3 py-2 text-muted-foreground">Valor</td>
              <td className="px-3 py-2 text-foreground break-all">{String(value)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  }
  const allEntries = flattenFields(value);
  const MAX = 20;
  const entries = allEntries.slice(0, MAX);
  if (entries.length === 0) {
    return <div className="text-xs text-muted-foreground italic px-3 py-3 rounded-md border bg-background">Sem informações para mostrar.</div>;
  }
  return (
    <div className="rounded-md border bg-background overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-muted/40">
          <tr>
            <th className="text-left font-medium text-muted-foreground px-3 py-2 w-[40%]">Campo</th>
            <th className="text-left font-medium text-muted-foreground px-3 py-2">Valor</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, i) => (
            <tr key={`${entry.path}-${i}`} className="border-t hover:bg-muted/20 transition-colors">
              <td className="px-3 py-2 text-muted-foreground align-top">
                <div className="font-medium text-foreground/80">{entry.label}</div>
                {entry.path !== entry.label.toLowerCase() && entry.path.includes(".") && (
                  <div className="text-[10px] text-muted-foreground/70 font-mono mt-0.5 truncate" title={entry.path}>
                    {entry.path}
                  </div>
                )}
              </td>
              <td className="px-3 py-2 text-foreground align-top break-words" title={typeof entry.value === "object" ? JSON.stringify(entry.value) : String(entry.value ?? "")}>
                {formatFieldValue(entry.value)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {allEntries.length > entries.length && (
        <div className="px-3 py-2 text-[11px] text-muted-foreground italic border-t bg-muted/20">
          + {allEntries.length - entries.length} {allEntries.length - entries.length === 1 ? "campo adicional" : "campos adicionais"} (veja em "Dados completos" abaixo)
        </div>
      )}
    </div>
  );
}

function formatFieldValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) {
      const d = new Date(v);
      if (!isNaN(d.getTime())) return d.toLocaleString("pt-BR");
    }
    return v.length > 120 ? `${v.slice(0, 120)}…` : v;
  }
  if (typeof v === "number") return v.toLocaleString("pt-BR");
  if (Array.isArray(v)) return `${v.length} ${v.length === 1 ? "item" : "itens"}`;
  if (typeof v === "object") {
    const keys = Object.keys(v as Record<string, unknown>);
    if (keys.length === 0) return "—";
    return `${keys.length} ${keys.length === 1 ? "campo" : "campos"} agrupados`;
  }
  return String(v);
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, loading, variant = "default", onClick }: { icon: LucideIcon; label: string; value: number | string; loading: boolean; variant?: "default" | "warning"; onClick?: () => void }) {
  return (
    <Card
      onClick={onClick}
      className={onClick ? "cursor-pointer hover:border-primary/50 hover:shadow-md transition-all" : undefined}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } } : undefined}
    >
      <CardContent className="p-5 flex items-center gap-4">
        <div className={`h-11 w-11 rounded-lg grid place-items-center ${
          variant === "warning" ? "bg-destructive/10 text-destructive" : "bg-primary-soft text-primary"
        }`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
          {loading ? <Skeleton className="h-7 w-16 mt-1" /> : <div className="text-2xl font-bold">{value}</div>}
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyOrg() {
  return (
    <div className="max-w-md mx-auto mt-20 text-center">
      <div className="w-14 h-14 rounded-full bg-primary-soft text-primary grid place-items-center mx-auto mb-4">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="text-xl font-semibold">Sem organização ativa</h2>
      <p className="text-muted-foreground mt-2 text-sm">
        Você ainda não pertence a nenhuma organização. Solicite ao administrador da plataforma para vincular sua conta.
      </p>
    </div>
  );
}

