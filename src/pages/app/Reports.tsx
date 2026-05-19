import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from "react";
import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/edge-functions";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  AreaChart, Area, PieChart, Pie, Cell, Legend, RadialBarChart, RadialBar,
} from "recharts";
import { Activity, MessageSquare, Ticket, Zap, TrendingUp, TrendingDown, AlertCircle, CheckCircle2, Eye, X, Download, FileText, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DaySeries = { day: string; date: string; mensagens: number; tickets: number; grupos: number; individuais: number };
type RuleSeries = { name: string; execucoes: number; disparos: number; taxa: number };
type N8nDaySeries = { day: string; date: string; sucesso: number; erros: number; execucoes: number; syncs: number };
type N8nTicketDaySeries = { day: string; date: string; criados: number; comentados: number };
type TicketEventRow = { event_type: string; created_at: string };
type N8nActionSeries = { action: string; sucesso: number; erros: number; total: number };
type WorkflowLog = { workflow_id: string | null; action: string; status: string; created_at: string };
type WorkflowRow = { id: string; name: string; is_active: boolean; n8n_workflow_id: string | null; last_synced_at: string | null; updated_at: string };
type MessageRow = {
  id: string;
  body: string | null;
  created_at: string;
  group_name: string | null;
  instance_id: string;
  is_group: boolean;
  message_timestamp: string;
  message_type: string;
  remote_jid: string;
  sender_name: string | null;
};
type TicketRow = {
  id: string;
  created_at: string;
  error_message: string | null;
  message_id: string | null;
  status: string;
  subject: string;
  updated_at: string;
  zoho_ticket_number: string | null;
};
type RuleExecutionRow = { rule_id: string; matched: boolean; executed_at: string; message_id: string | null };
type RuleRow = { id: string; name: string };
type InstanceOption = { id: string; name: string; instance_name: string };

type DetailMetric = {
  type: "messages" | "tickets" | "n8n" | "ticket_events";
  metric?: string;
  label: string;
  date?: string;
  value?: string;
};

const PAGE_SIZE = 8;

const PERIOD_OPTIONS = [
  { value: "7", label: "Últimos 7 dias" },
  { value: "14", label: "Últimos 14 dias" },
  { value: "30", label: "Últimos 30 dias" },
];

const STATUS_COLORS: Record<string, string> = {
  pending: "hsl(var(--warning))",
  created: "hsl(var(--success))",
  failed: "hsl(var(--destructive))",
  synced: "hsl(var(--primary))",
};

function KpiCard({ icon: Icon, label, value, delta, hint, tone = "primary" }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  delta?: number;
  hint?: string;
  tone?: "primary" | "accent" | "success" | "warning" | "destructive";
}) {
  const toneBg = {
    primary: "bg-primary-soft text-primary",
    accent: "bg-accent-soft text-accent",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    destructive: "bg-destructive/10 text-destructive",
  }[tone];
  const positive = delta !== undefined && delta >= 0;
  return (
    <Card className="shadow-card hover:shadow-elevated transition-shadow">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div className={`p-2 rounded-lg ${toneBg}`}><Icon className="h-5 w-5" /></div>
          {delta !== undefined && (
            <Badge variant="secondary" className={`gap-1 ${positive ? "text-success" : "text-destructive"}`}>
              {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {Math.abs(delta).toFixed(0)}%
            </Badge>
          )}
        </div>
        <div className="mt-4">
          <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium">{label}</p>
          <p className="text-2xl font-bold tracking-tight mt-1">{value}</p>
          {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

const tooltipStyle = {
  background: "hsl(var(--card) / 0.95)",
  border: "1px solid hsl(var(--border))",
  borderRadius: 14,
  boxShadow: "0 20px 48px -16px hsl(222 47% 11% / .25)",
  fontSize: 12,
  backdropFilter: "blur(8px)",
  padding: "10px 12px",
};

type TooltipPayloadItem = { name?: string; value?: number | string; color?: string; dataKey?: string };
function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayloadItem[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={tooltipStyle}>
      {label && <div className="text-[11px] font-semibold text-foreground mb-1.5 uppercase tracking-wide">{label}</div>}
      <div className="space-y-1">
        {payload.map((item, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className="h-2 w-2 rounded-full" style={{ background: item.color }} />
            <span className="text-muted-foreground">{item.name}</span>
            <span className="ml-auto font-semibold tabular-nums text-foreground">{Number(item.value ?? 0).toLocaleString("pt-BR")}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function formatDateTime(value?: string | null) {
  return value ? new Date(value).toLocaleString("pt-BR") : "—";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
}

function sameDay(value: string, day?: string) {
  return !day || value.slice(0, 10) === day;
}

function statusVariant(status: string): "default" | "destructive" | "secondary" | "outline" {
  if (status === "created" || status === "synced") return "default";
  if (status === "failed" || status === "error") return "destructive";
  if (status === "pending") return "secondary";
  return "outline";
}

export default function Reports() {
  const { organizationId } = useActiveOrg();
  const [series, setSeries] = useState<DaySeries[]>([]);
  const [byRule, setByRule] = useState<RuleSeries[]>([]);
  const [n8nSeries, setN8nSeries] = useState<N8nDaySeries[]>([]);
  const [n8nActions, setN8nActions] = useState<N8nActionSeries[]>([]);
  const [workflowHealth, setWorkflowHealth] = useState<{ status: string; total: number; fill: string }[]>([]);
  const [n8nTicketSeries, setN8nTicketSeries] = useState<N8nTicketDaySeries[]>([]);
  const [instances, setInstances] = useState<InstanceOption[]>([]);
  const [topInstances, setTopInstances] = useState<{ id: string; name: string; total: number }[]>([]);
  const [ticketStatus, setTicketStatus] = useState<{ status: string; total: number; fill: string }[]>([]);
  const [reportMessages, setReportMessages] = useState<MessageRow[]>([]);
  const [reportTickets, setReportTickets] = useState<TicketRow[]>([]);
  const [messageById, setMessageById] = useState<Record<string, MessageRow>>({});
  const [reportLogs, setReportLogs] = useState<WorkflowLog[]>([]);
  const [reportTicketEvents, setReportTicketEvents] = useState<TicketEventRow[]>([]);
  const [ticketPage, setTicketPage] = useState(1);
  const [detailMetric, setDetailMetric] = useState<DetailMetric | null>(null);
  const [contextTicket, setContextTicket] = useState<TicketRow | null>(null);
  const [totals, setTotals] = useState({ messages: 0, tickets: 0, n8nCreated: 0, n8nCommented: 0, ruleHits: 0, ruleTotal: 0, prevMessages: 0, prevTickets: 0 });
  const [instanceFilter, setInstanceFilter] = useState("all");
  const [conversationFilter, setConversationFilter] = useState("all");
  const [period, setPeriod] = useState("14");
  const [ticketStatusFilter, setTicketStatusFilter] = useState("all");
  const [ticketSearch, setTicketSearch] = useState("");
  const [ticketDateFrom, setTicketDateFrom] = useState("");
  const [ticketDateTo, setTicketDateTo] = useState("");

  const load = useCallback(async () => {
    if (!organizationId) return;
    const days = parseInt(period, 10);
    const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
    const prevSince = new Date(Date.now() - 2 * days * 24 * 3600 * 1000).toISOString();

    let msgQuery = supabase.from("evolution_messages").select("id, body, created_at, group_name, instance_id, is_group, message_timestamp, message_type, remote_jid, sender_name").eq("organization_id", organizationId).gte("message_timestamp", since);
    if (instanceFilter !== "all") msgQuery = msgQuery.eq("instance_id", instanceFilter);
    if (conversationFilter !== "all") msgQuery = msgQuery.eq("is_group", conversationFilter === "groups");

    const [{ data: msgs }, { data: prevMsgs }, { data: tk }, { data: prevTk }, { data: execs }, { data: workflowLogs }, { data: workflows }, { data: inst }, { data: tEvents }] = await Promise.all([
      msgQuery,
      supabase.from("evolution_messages").select("id", { count: "exact", head: false }).eq("organization_id", organizationId).gte("message_timestamp", prevSince).lt("message_timestamp", since),
      supabase.from("zoho_tickets").select("id, created_at, error_message, message_id, status, subject, updated_at, zoho_ticket_number").eq("organization_id", organizationId).gte("created_at", since).order("created_at", { ascending: false }),
      supabase.from("zoho_tickets").select("id", { count: "exact", head: false }).eq("organization_id", organizationId).gte("created_at", prevSince).lt("created_at", since),
      supabase.from("rule_executions").select("rule_id, matched, executed_at, message_id").eq("organization_id", organizationId).gte("executed_at", since),
      supabase.from("automation_workflow_logs").select("workflow_id, action, status, created_at").eq("organization_id", organizationId).gte("created_at", since),
      supabase.from("automation_workflows").select("id, name, is_active, n8n_workflow_id, last_synced_at, updated_at").eq("organization_id", organizationId),
      supabase.from("evolution_instances").select("id, name, instance_name").eq("organization_id", organizationId).order("name", { ascending: true }),
      supabase.from("ticket_events").select("event_type, created_at").eq("organization_id", organizationId).in("event_type", ["n8n_created", "n8n_commented"]).gte("created_at", since),
    ]);

    const messageRows = (msgs ?? []) as MessageRow[];
    const filteredMessageIds = new Set(messageRows.map((m) => m.id));
    const hasMessageFilter = instanceFilter !== "all" || conversationFilter !== "all";
    const ticketRows = ((tk ?? []) as TicketRow[]).filter((t) => !hasMessageFilter || (t.message_id && filteredMessageIds.has(t.message_id)));
    const executionRows = ((execs ?? []) as RuleExecutionRow[]).filter((e) => !hasMessageFilter || (e.message_id && filteredMessageIds.has(e.message_id)));
    const logRows = (workflowLogs ?? []) as WorkflowLog[];
    const workflowRows = (workflows ?? []) as WorkflowRow[];
    const instanceList = (inst as InstanceOption[]) ?? [];
    const ticketEvents = (tEvents ?? []) as TicketEventRow[];
    const ticketMessageIds = Array.from(new Set(ticketRows.map((t) => t.message_id).filter(Boolean))) as string[];
    const extraMessages = ticketMessageIds.length
      ? ((await supabase.from("evolution_messages")
        .select("id, body, created_at, group_name, instance_id, is_group, message_timestamp, message_type, remote_jid, sender_name")
        .eq("organization_id", organizationId)
        .in("id", ticketMessageIds)).data ?? []) as MessageRow[]
      : [];
    const messagesById = [...messageRows, ...extraMessages].reduce<Record<string, MessageRow>>((acc, message) => {
      acc[message.id] = message;
      return acc;
    }, {});
    setInstances(instanceList);
    setReportMessages(messageRows);
    setReportTickets(ticketRows);
    setMessageById(messagesById);
    setReportLogs(logRows);
    setReportTicketEvents(ticketEvents);

    // Daily aggregation
    const daysMap: Record<string, DaySeries> = {};
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      daysMap[key] = { day: key.slice(5), date: key, mensagens: 0, tickets: 0, grupos: 0, individuais: 0 };
    }
    messageRows.forEach((m) => {
      const k = (m.message_timestamp as string).slice(0, 10);
      if (daysMap[k]) {
        daysMap[k].mensagens++;
        if (m.is_group) daysMap[k].grupos++;
        else daysMap[k].individuais++;
      }
    });
    ticketRows.forEach((t) => {
      const k = (t.created_at as string).slice(0, 10);
      if (daysMap[k]) daysMap[k].tickets++;
    });
    setSeries(Object.values(daysMap));

    // n8n daily — start from local workflow logs
    const n8nDays: Record<string, N8nDaySeries> = {};
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      n8nDays[key] = { day: key.slice(5), date: key, sucesso: 0, erros: 0, execucoes: 0, syncs: 0 };
    }
    const actionMap = new Map<string, N8nActionSeries>();
    logRows.forEach((log) => {
      const k = (log.created_at as string).slice(0, 10);
      if (n8nDays[k]) {
        if (log.action === "sync" || log.action === "import") n8nDays[k].syncs++;
      }
      const cur = actionMap.get(log.action) ?? { action: log.action, sucesso: 0, erros: 0, total: 0 };
      cur.total++;
      if (log.status === "error") cur.erros++;
      if (log.status === "success") cur.sucesso++;
      actionMap.set(log.action, cur);
    });

    // Merge real n8n executions from the n8n API (gives execucoes / sucesso / erros)
    try {
      const data = await invokeEdgeFunction<{ ok?: boolean; executions?: Array<{ status?: string; finished?: boolean; startedAt?: string; stoppedAt?: string }> }>(
        "n8n-workflows",
        { body: { operation: "executions", organization_id: organizationId, limit: 100 } },
      );
      const sinceMs = Date.now() - days * 24 * 3600 * 1000;
      const execRows = data?.executions ?? [];
      execRows.forEach((ex) => {
        const ts = ex.startedAt ?? ex.stoppedAt;
        if (!ts) return;
        const t = new Date(ts).getTime();
        if (Number.isNaN(t) || t < sinceMs) return;
        const k = new Date(ts).toISOString().slice(0, 10);
        if (!n8nDays[k]) return;
        n8nDays[k].execucoes++;
        const status = String(ex.status ?? "").toLowerCase();
        const isError = status === "error" || status === "failed" || ex.finished === false;
        if (isError) n8nDays[k].erros++;
        else n8nDays[k].sucesso++;
      });
      const total = execRows.length;
      if (total > 0) {
        const errors = execRows.filter((ex) => {
          const status = String(ex.status ?? "").toLowerCase();
          return status === "error" || status === "failed" || ex.finished === false;
        }).length;
        actionMap.set("execute", { action: "execute", sucesso: total - errors, erros: errors, total });
      }
    } catch {
      // n8n indisponível — mantém apenas dados locais
    }

    setN8nSeries(Object.values(n8nDays));
    setN8nActions(Array.from(actionMap.values()).sort((a, b) => b.total - a.total));

    const ativos = workflowRows.filter((w) => w.is_active).length;
    const inativos = workflowRows.filter((w) => !w.is_active).length;
    const sincronizados = workflowRows.filter((w) => w.n8n_workflow_id && w.last_synced_at && new Date(w.last_synced_at) >= new Date(w.updated_at)).length;
    const pendentes = workflowRows.filter((w) => !w.n8n_workflow_id || !w.last_synced_at || new Date(w.updated_at) > new Date(w.last_synced_at)).length;
    setWorkflowHealth([
      { status: "Ativos", total: ativos, fill: "hsl(var(--success))" },
      { status: "Inativos", total: inativos, fill: "hsl(var(--muted-foreground))" },
      { status: "Sincronizados", total: sincronizados, fill: "hsl(var(--primary))" },
      { status: "Pendentes", total: pendentes, fill: "hsl(var(--warning))" },
    ]);

    // n8n ticket events
    const ticketDays: Record<string, N8nTicketDaySeries> = {};
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      ticketDays[key] = { day: key.slice(5), date: key, criados: 0, comentados: 0 };
    }
    let n8nCreated = 0, n8nCommented = 0;
    ticketEvents.forEach((ev) => {
      const k = (ev.created_at as string).slice(0, 10);
      if (!ticketDays[k]) return;
      if (ev.event_type === "n8n_created") { ticketDays[k].criados++; n8nCreated++; }
      else if (ev.event_type === "n8n_commented") { ticketDays[k].comentados++; n8nCommented++; }
    });
    setN8nTicketSeries(Object.values(ticketDays));

    // Top instances
    const instMap = new Map<string, number>();
    messageRows.forEach((m) => instMap.set(m.instance_id, (instMap.get(m.instance_id) ?? 0) + 1));
    const top = Array.from(instMap.entries())
      .map(([id, total]) => {
        const i = instanceList.find((x) => x.id === id);
        return { id, name: i?.name || i?.instance_name || "—", total };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
    setTopInstances(top);

    // Ticket status
    const statusMap = new Map<string, number>();
    ticketRows.forEach((t) => statusMap.set(t.status, (statusMap.get(t.status) ?? 0) + 1));
    setTicketStatus(Array.from(statusMap.entries()).map(([status, total]) => ({
      status, total, fill: STATUS_COLORS[status] ?? "hsl(var(--muted-foreground))",
    })));

    // Rule performance
    const rmap = new Map<string, { matched: number; total: number }>();
    executionRows.forEach((e) => {
      const cur = rmap.get(e.rule_id) ?? { matched: 0, total: 0 };
      cur.total++;
      if (e.matched) cur.matched++;
      rmap.set(e.rule_id, cur);
    });
    const ruleIds = Array.from(rmap.keys());
    const rules = ruleIds.length
      ? ((await supabase.from("automation_rules").select("id, name").in("id", ruleIds)).data ?? []) as RuleRow[]
      : [];
    setByRule(rules.map((r) => {
      const stats = rmap.get(r.id)!;
      return { name: r.name, execucoes: stats.total, disparos: stats.matched, taxa: stats.total ? (stats.matched / stats.total) * 100 : 0 };
    }).sort((a, b) => b.execucoes - a.execucoes));

    const ruleHits = executionRows.filter((e) => e.matched).length;
    setTotals({
      messages: messageRows.length,
      tickets: ticketRows.length,
      n8nCreated,
      n8nCommented,
      ruleHits,
      ruleTotal: executionRows.length,
      prevMessages: (prevMsgs ?? []).length,
      prevTickets: (prevTk ?? []).length,
    });
  }, [organizationId, instanceFilter, conversationFilter, period]);

  const refresh = useCallback(() => {
    startTransition(() => { void load(); });
  }, [load]);

  useEffect(() => {
    setTicketPage(1);
    void load();
  }, [load]);

  // Realtime status drives polling cadence: 60s when subscribed (fallback), 25s when offline.
  const [realtimeOk, setRealtimeOk] = useState(false);
  useAutoRefresh(refresh, realtimeOk ? 60000 : 25000, !!organizationId);

  // Realtime: refresh n8n-related cards as soon as related rows change.
  // Uses a leading-edge + trailing debounce to coalesce bursts and avoid flicker.
  const lastRunRef = useRef(0);
  const trailingTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!organizationId) return;
    const MIN_GAP = 1500; // ms — coalesce bursts within this window
    const trigger = () => {
      const now = Date.now();
      const since = now - lastRunRef.current;
      if (since >= MIN_GAP) {
        lastRunRef.current = now;
        refresh();
      } else {
        if (trailingTimerRef.current) window.clearTimeout(trailingTimerRef.current);
        trailingTimerRef.current = window.setTimeout(() => {
          lastRunRef.current = Date.now();
          refresh();
        }, MIN_GAP - since);
      }
    };
    const filter = `organization_id=eq.${organizationId}`;
    const ch = supabase.channel(`reports-realtime:${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "automation_workflow_logs", filter }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "automation_workflows", filter }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_events", filter }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "rule_executions", filter }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "zoho_tickets", filter }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "evolution_messages", filter }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "evolution_instances", filter }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "automation_rules", filter }, trigger)
      .subscribe((status) => {
        setRealtimeOk(status === "SUBSCRIBED");
      });
    return () => {
      if (trailingTimerRef.current) window.clearTimeout(trailingTimerRef.current);
      supabase.removeChannel(ch);
      setRealtimeOk(false);
    };
  }, [organizationId, refresh]);

  const messagesDelta = useMemo(() => totals.prevMessages ? ((totals.messages - totals.prevMessages) / totals.prevMessages) * 100 : undefined, [totals]);
  const ticketsDelta = useMemo(() => totals.prevTickets ? ((totals.tickets - totals.prevTickets) / totals.prevTickets) * 100 : undefined, [totals]);
  const conversionRate = totals.messages ? ((totals.tickets / totals.messages) * 100).toFixed(1) : "0.0";
  const ruleMatchRate = totals.ruleTotal ? ((totals.ruleHits / totals.ruleTotal) * 100).toFixed(1) : "0.0";

  const n8nTotals = useMemo(() => {
    const sucesso = n8nSeries.reduce((s, d) => s + d.sucesso, 0);
    const erros = n8nSeries.reduce((s, d) => s + d.erros, 0);
    const total = sucesso + erros;
    return { sucesso, erros, total, taxa: total ? (sucesso / total) * 100 : 0 };
  }, [n8nSeries]);

  const filteredTickets = useMemo(() => {
    const search = ticketSearch.trim().toLowerCase();
    const fromTs = ticketDateFrom ? new Date(ticketDateFrom + "T00:00:00").getTime() : null;
    const toTs = ticketDateTo ? new Date(ticketDateTo + "T23:59:59").getTime() : null;
    return reportTickets.filter((t) => {
      if (ticketStatusFilter !== "all" && t.status !== ticketStatusFilter) return false;
      const ts = new Date(t.created_at).getTime();
      if (fromTs !== null && ts < fromTs) return false;
      if (toTs !== null && ts > toTs) return false;
      if (search) {
        const m = t.message_id ? messageById[t.message_id] : undefined;
        const hay = `${t.subject} ${t.zoho_ticket_number ?? ""} ${m?.body ?? ""} ${m?.sender_name ?? ""} ${m?.remote_jid ?? ""}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
  }, [reportTickets, ticketStatusFilter, ticketSearch, ticketDateFrom, ticketDateTo, messageById]);

  const ticketPages = Math.max(1, Math.ceil(filteredTickets.length / PAGE_SIZE));
  const paginatedTickets = filteredTickets.slice((ticketPage - 1) * PAGE_SIZE, ticketPage * PAGE_SIZE);
  const ticketStatusOptions = useMemo(() => Array.from(new Set(reportTickets.map((t) => t.status))), [reportTickets]);

  useEffect(() => { setTicketPage(1); }, [ticketStatusFilter, ticketSearch, ticketDateFrom, ticketDateTo]);

  const buildContextUrl = (id: string) => `${window.location.origin}/app/tickets?ticket=${id}`;

  const exportCsv = () => {
    const headers = ["Ticket ID", "Número Zoho", "Assunto", "Status", "Mensagem", "Remetente", "Criado em", "Atualizado em", "Erro", "Link de contexto"];
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = filteredTickets.map((t) => {
      const m = t.message_id ? messageById[t.message_id] : undefined;
      return [
        t.id,
        t.zoho_ticket_number ?? "",
        t.subject,
        t.status,
        (m?.body ?? "").replace(/\s+/g, " ").trim(),
        m?.sender_name ?? m?.remote_jid ?? "",
        new Date(t.created_at).toISOString(),
        new Date(t.updated_at).toISOString(),
        t.error_message ?? "",
        buildContextUrl(t.id),
      ].map((v) => escape(String(v))).join(",");
    });
    const csv = [headers.map(escape).join(","), ...rows].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `relatorio-tickets-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const w = window.open("", "_blank", "width=1024,height=768");
    if (!w) return;
    const rowsHtml = filteredTickets.map((t) => {
      const m = t.message_id ? messageById[t.message_id] : undefined;
      const ctx = buildContextUrl(t.id);
      return `<tr>
        <td>${t.zoho_ticket_number ?? "—"}</td>
        <td>${escapeHtml(t.subject)}</td>
        <td>${t.status}</td>
        <td>${escapeHtml(m?.body ?? "—")}</td>
        <td>${escapeHtml(m?.sender_name ?? m?.remote_jid ?? "—")}</td>
        <td>${new Date(t.created_at).toLocaleString("pt-BR")}</td>
        <td>${new Date(t.updated_at).toLocaleString("pt-BR")}</td>
        <td><a href="${ctx}">contexto</a></td>
      </tr>`;
    }).join("");
    const filtersDesc = [
      `Período: ${PERIOD_OPTIONS.find((p) => p.value === period)?.label ?? period}`,
      ticketStatusFilter !== "all" ? `Status: ${ticketStatusFilter}` : null,
      ticketDateFrom ? `De: ${ticketDateFrom}` : null,
      ticketDateTo ? `Até: ${ticketDateTo}` : null,
      ticketSearch ? `Busca: "${ticketSearch}"` : null,
    ].filter(Boolean).join(" · ");

    w.document.write(`<!doctype html><html><head><title>Relatório de tickets</title>
      <style>
        body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;padding:24px;}
        h1{font-size:20px;margin:0 0 4px;}
        .meta{color:#64748b;font-size:12px;margin-bottom:18px;}
        table{width:100%;border-collapse:collapse;font-size:11px;}
        th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left;vertical-align:top;}
        th{background:#f1f5f9;font-weight:600;}
        tr:nth-child(even) td{background:#fafafa;}
        a{color:#2563eb;}
        @media print { .noprint{display:none;} }
      </style></head><body>
      <h1>Relatório de Tickets</h1>
      <div class="meta">Gerado em ${new Date().toLocaleString("pt-BR")} · ${filteredTickets.length} ticket(s) · ${filtersDesc}</div>
      <button class="noprint" onclick="window.print()" style="margin-bottom:12px;padding:6px 12px;cursor:pointer;">Imprimir / salvar PDF</button>
      <table>
        <thead><tr><th>#</th><th>Assunto</th><th>Status</th><th>Mensagem</th><th>Remetente</th><th>Criado</th><th>Atualizado</th><th>Contexto</th></tr></thead>
        <tbody>${rowsHtml || `<tr><td colspan="8" style="text-align:center;color:#64748b;padding:24px;">Sem tickets para os filtros atuais.</td></tr>`}</tbody>
      </table>
      <script>setTimeout(()=>window.print(),300);</script>
      </body></html>`);
    w.document.close();
  };

  const detailRows = useMemo(() => {
    if (!detailMetric) return [];
    if (detailMetric.type === "messages") {
      return reportMessages.filter((message) => {
        if (!sameDay(message.message_timestamp, detailMetric.date)) return false;
        if (detailMetric.metric === "grupos") return message.is_group;
        if (detailMetric.metric === "individuais") return !message.is_group;
        if (detailMetric.value) return message.instance_id === detailMetric.value;
        return true;
      });
    }
    if (detailMetric.type === "tickets") {
      return reportTickets.filter((ticket) => {
        if (!sameDay(ticket.created_at, detailMetric.date)) return false;
        return !detailMetric.value || ticket.status === detailMetric.value;
      });
    }
    if (detailMetric.type === "n8n") {
      return reportLogs.filter((log) => {
        if (!sameDay(log.created_at, detailMetric.date)) return false;
        if (detailMetric.metric === "sucesso") return log.status === "success";
        if (detailMetric.metric === "erros") return log.status === "error";
        return !detailMetric.value || log.action === detailMetric.value;
      });
    }
    return reportTicketEvents.filter((event) => {
      if (!sameDay(event.created_at, detailMetric.date)) return false;
      if (detailMetric.metric === "criados") return event.event_type === "n8n_created";
      if (detailMetric.metric === "comentados") return event.event_type === "n8n_commented";
      return true;
    });
  }, [detailMetric, reportLogs, reportMessages, reportTicketEvents, reportTickets]);

  const openDayDetail = (payload: unknown, type: DetailMetric["type"], metric: string, label: string) => {
    const row = payload as { date?: string; payload?: { date?: string }; activePayload?: { payload?: { date?: string } }[] };
    const date = row.payload?.date ?? row.date ?? row.activePayload?.[0]?.payload?.date;
    setDetailMetric({ type, metric, label, date });
  };

  const openItemDetail = (payload: unknown, config: DetailMetric) => {
    const row = payload as { id?: string; status?: string; action?: string; payload?: { id?: string; status?: string; action?: string } };
    const source = row.payload ?? row;
    setDetailMetric({ ...config, value: config.value ?? source.id ?? source.status ?? source.action });
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Relatórios</h1>
          <p className="text-muted-foreground mt-1">Visão analítica da operação · {PERIOD_OPTIONS.find((p) => p.value === period)?.label.toLowerCase()}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 md:w-auto w-full">
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-full sm:w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent>{PERIOD_OPTIONS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={instanceFilter} onValueChange={setInstanceFilter}>
            <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Instância" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as instâncias</SelectItem>
              {instances.map((inst) => <SelectItem key={inst.id} value={inst.id}>{inst.name || inst.instance_name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={conversationFilter} onValueChange={setConversationFilter}>
            <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Conversa" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Grupos e individuais</SelectItem>
              <SelectItem value="groups">Somente grupos</SelectItem>
              <SelectItem value="individual">Somente individuais</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard icon={MessageSquare} label="Mensagens" value={totals.messages.toLocaleString("pt-BR")} delta={messagesDelta} hint={`${totals.prevMessages.toLocaleString("pt-BR")} no período anterior`} tone="primary" />
        <KpiCard icon={Ticket} label="Tickets criados" value={totals.tickets.toLocaleString("pt-BR")} delta={ticketsDelta} hint={`Conversão ${conversionRate}%`} tone="accent" />
        <KpiCard icon={Zap} label="Tickets criados via n8n" value={totals.n8nCreated.toLocaleString("pt-BR")} hint="Eventos n8n_created no período" tone="success" />
        <KpiCard icon={MessageSquare} label="Tickets comentados via n8n" value={totals.n8nCommented.toLocaleString("pt-BR")} hint="Eventos n8n_commented no período" tone="success" />
        <KpiCard icon={Activity} label="Taxa de match" value={`${ruleMatchRate}%`} hint={`${totals.ruleHits}/${totals.ruleTotal} execuções`} tone="warning" />
      </div>

      {detailMetric && (
        <Card className="shadow-card border-primary/30">
          <CardHeader className="flex flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle>Detalhes · {detailMetric.label}</CardTitle>
              <CardDescription>
                Lista filtrada {detailMetric.date ? `do dia ${new Date(`${detailMetric.date}T00:00:00`).toLocaleDateString("pt-BR")}` : "do período selecionado"} · {detailRows.length} registro(s)
              </CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setDetailMetric(null)} aria-label="Fechar detalhes">
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            {detailRows.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Nenhum registro para o recorte selecionado.</p>
            ) : detailMetric.type === "messages" ? (
              <div className="space-y-3">
                {(detailRows as MessageRow[]).map((message) => (
                  <div key={message.id} className="rounded-lg border p-3">
                    <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span>{message.sender_name || message.remote_jid}</span>
                      <span>{formatDateTime(message.message_timestamp)}</span>
                    </div>
                    <p className="mt-1 text-sm break-words">{message.body || <em className="text-muted-foreground">(sem texto — {message.message_type})</em>}</p>
                    <Badge variant="secondary" className="mt-2">{message.is_group ? message.group_name || "Grupo" : "Individual"}</Badge>
                  </div>
                ))}
              </div>
            ) : detailMetric.type === "tickets" ? (
              <div className="space-y-3">
                {(detailRows as TicketRow[]).map((ticket) => {
                  const message = ticket.message_id ? messageById[ticket.message_id] : undefined;
                  return (
                    <div key={ticket.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {ticket.zoho_ticket_number && <Badge variant="outline">#{ticket.zoho_ticket_number}</Badge>}
                        <Badge variant={statusVariant(ticket.status)}>{ticket.status}</Badge>
                        <span className="ml-auto text-xs text-muted-foreground">{formatDateTime(ticket.created_at)}</span>
                      </div>
                      <p className="mt-2 text-sm font-medium">{ticket.subject}</p>
                      <p className="mt-1 text-xs text-muted-foreground break-words">
                        Contexto: {message?.body || message?.group_name || message?.remote_jid || "mensagem não vinculada"}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : detailMetric.type === "n8n" ? (
              <div className="space-y-2">
                {(detailRows as WorkflowLog[]).map((log, index) => (
                  <div key={`${log.created_at}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                    <span className="font-medium">{log.action}</span>
                    <Badge variant={statusVariant(log.status)}>{log.status}</Badge>
                    <span className="text-xs text-muted-foreground">{formatDateTime(log.created_at)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {(detailRows as TicketEventRow[]).map((event, index) => (
                  <div key={`${event.created_at}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                    <span className="font-medium">{event.event_type}</span>
                    <span className="text-xs text-muted-foreground">{formatDateTime(event.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="shadow-card">
        <CardHeader className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
          <div>
            <CardTitle>Tickets do relatório</CardTitle>
            <CardDescription>Filtre por status, mensagem e data. Exporte para CSV ou PDF com link direto ao contexto.</CardDescription>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={exportCsv} disabled={filteredTickets.length === 0}>
              <Download className="h-4 w-4 mr-1" /> CSV
            </Button>
            <Button size="sm" variant="outline" onClick={exportPdf} disabled={filteredTickets.length === 0}>
              <FileText className="h-4 w-4 mr-1" /> PDF
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-0">
          <div className="grid gap-3 px-4 md:grid-cols-4">
            <div>
              <Label className="text-xs">Buscar mensagem</Label>
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input value={ticketSearch} onChange={(e) => setTicketSearch(e.target.value)} placeholder="assunto, número, conteúdo..." className="pl-7 h-9" />
              </div>
            </div>
            <div>
              <Label className="text-xs">Status</Label>
              <Select value={ticketStatusFilter} onValueChange={setTicketStatusFilter}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {ticketStatusOptions.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">De</Label>
              <Input type="date" value={ticketDateFrom} onChange={(e) => setTicketDateFrom(e.target.value)} className="h-9" />
            </div>
            <div>
              <Label className="text-xs">Até</Label>
              <Input type="date" value={ticketDateTo} onChange={(e) => setTicketDateTo(e.target.value)} className="h-9" />
            </div>
          </div>
          {filteredTickets.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{reportTickets.length === 0 ? "Sem tickets no período selecionado." : "Nenhum ticket corresponde aos filtros aplicados."}</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Ticket</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Mensagem</TableHead>
                    <TableHead>Criado em</TableHead>
                    <TableHead>Atualizado em</TableHead>
                    <TableHead className="text-right">Contexto</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedTickets.map((ticket) => {
                    const message = ticket.message_id ? messageById[ticket.message_id] : undefined;
                    return (
                      <TableRow key={ticket.id}>
                        <TableCell className="font-medium">
                          <div className="space-y-1">
                            <span>{ticket.subject}</span>
                            {ticket.zoho_ticket_number && <Badge variant="outline">#{ticket.zoho_ticket_number}</Badge>}
                          </div>
                        </TableCell>
                        <TableCell><Badge variant={statusVariant(ticket.status)}>{ticket.status}</Badge></TableCell>
                        <TableCell className="max-w-[320px]">
                          <p className="truncate text-sm">{message?.body || <em className="text-muted-foreground">Sem mensagem vinculada</em>}</p>
                          {ticket.error_message && <p className="mt-1 truncate text-xs text-destructive">{ticket.error_message}</p>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(ticket.created_at)}</TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(ticket.updated_at)}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="outline" size="sm" onClick={() => setContextTicket(ticket)}>
                            <Eye className="h-4 w-4" /> Ver contexto
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <div className="flex items-center justify-between gap-3 px-4 pb-4 text-sm text-muted-foreground">
                <span>Página {ticketPage} de {ticketPages} · {filteredTickets.length} ticket(s)</span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={ticketPage === 1} onClick={() => setTicketPage((page) => Math.max(1, page - 1))}>Anterior</Button>
                  <Button variant="outline" size="sm" disabled={ticketPage === ticketPages} onClick={() => setTicketPage((page) => Math.min(ticketPages, page + 1))}>Próxima</Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {contextTicket && (
        <Card className="shadow-card border-accent/40">
          <CardHeader className="flex flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle>Contexto do ticket</CardTitle>
              <CardDescription>{contextTicket.subject}</CardDescription>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setContextTicket(null)} aria-label="Fechar contexto">
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {contextTicket.zoho_ticket_number && <Badge variant="outline">#{contextTicket.zoho_ticket_number}</Badge>}
              <Badge variant={statusVariant(contextTicket.status)}>{contextTicket.status}</Badge>
              <span className="text-xs text-muted-foreground">Criado {formatDateTime(contextTicket.created_at)} · Atualizado {formatDateTime(contextTicket.updated_at)}</span>
            </div>
            {contextTicket.error_message && <p className="text-sm text-destructive">{contextTicket.error_message}</p>}
            {contextTicket.message_id && messageById[contextTicket.message_id] ? (
              <div className="rounded-lg border bg-muted/20 p-4">
                <p className="text-xs text-muted-foreground">Mensagem original · {formatDateTime(messageById[contextTicket.message_id].message_timestamp)}</p>
                <p className="mt-2 break-words text-sm">{messageById[contextTicket.message_id].body || <em className="text-muted-foreground">(sem texto — {messageById[contextTicket.message_id].message_type})</em>}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                  <Badge variant="secondary">{messageById[contextTicket.message_id].is_group ? messageById[contextTicket.message_id].group_name || "Grupo" : "Individual"}</Badge>
                  <span>Remetente: {messageById[contextTicket.message_id].sender_name || messageById[contextTicket.message_id].remote_jid}</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Este ticket não possui mensagem de contexto vinculada.</p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Volume area chart */}
      <Card className="shadow-card">
        <CardHeader>
          <CardTitle>Volume de mensagens e tickets</CardTitle>
          <CardDescription>Tendência diária no período selecionado</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="gradMsg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradTk" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(var(--accent))" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="hsl(var(--accent))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} domain={[0, 'auto']} stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
              <Area type="monotone" dataKey="mensagens" name="Mensagens" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#gradMsg)" className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "messages", "mensagens", "Mensagens")} />
              <Area type="monotone" dataKey="tickets" name="Tickets" stroke="hsl(var(--accent))" strokeWidth={2} fill="url(#gradTk)" className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "tickets", "tickets", "Tickets")} />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid xl:grid-cols-3 gap-6">
        {/* Group vs Individual */}
        <Card className="shadow-card xl:col-span-2">
          <CardHeader>
            <CardTitle>Grupos × Individuais</CardTitle>
            <CardDescription>Distribuição diária de mensagens por tipo de conversa</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} domain={[0, 'auto']} stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                <Bar dataKey="grupos" name="Grupos" stackId="a" fill="hsl(var(--primary))" radius={[0, 0, 0, 0]} className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "messages", "grupos", "Mensagens em grupos")} />
                <Bar dataKey="individuais" name="Individuais" stackId="a" fill="hsl(var(--accent))" radius={[6, 6, 0, 0]} className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "messages", "individuais", "Mensagens individuais")} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Ticket status pie */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Status dos tickets</CardTitle>
            <CardDescription>Distribuição atual</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {ticketStatus.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem tickets no período.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={ticketStatus} dataKey="total" nameKey="status" cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={2} className="cursor-pointer" onClick={(payload) => openItemDetail(payload, { type: "tickets", label: "Tickets por status" })}>
                    {ticketStatus.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid xl:grid-cols-2 gap-6">
        {/* n8n trend */}
        <Card className="shadow-card">
          <CardHeader className="flex flex-row items-start justify-between space-y-0">
            <div>
              <CardTitle>n8n · Execuções e qualidade</CardTitle>
              <CardDescription>Sucesso, erros e operações por dia</CardDescription>
            </div>
            <Badge variant="secondary" className="gap-1">
              {n8nTotals.taxa >= 90 ? <CheckCircle2 className="h-3 w-3 text-success" /> : <AlertCircle className="h-3 w-3 text-warning" />}
              {n8nTotals.taxa.toFixed(0)}% sucesso
            </Badge>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={n8nSeries} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradOk" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--success))" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="hsl(var(--success))" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradErr" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(var(--destructive))" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="hsl(var(--destructive))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} domain={[0, 'auto']} stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                <Area type="monotone" dataKey="sucesso" name="Sucesso" stroke="hsl(var(--success))" strokeWidth={2} fill="url(#gradOk)" className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "n8n", "sucesso", "n8n com sucesso")} />
                <Area type="monotone" dataKey="erros" name="Erros" stroke="hsl(var(--destructive))" strokeWidth={2} fill="url(#gradErr)" className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "n8n", "erros", "n8n com erros")} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Workflow health radial */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>n8n · Saúde dos workflows</CardTitle>
            <CardDescription>Estado atual da sincronização</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <RadialBarChart innerRadius="25%" outerRadius="100%" data={workflowHealth} startAngle={90} endAngle={-270}>
                <RadialBar background dataKey="total" cornerRadius={8} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
                <Legend iconSize={10} layout="vertical" verticalAlign="middle" align="right" wrapperStyle={{ fontSize: 12 }} />
              </RadialBarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* n8n tickets */}
      <Card className="shadow-card">
        <CardHeader>
          <CardTitle>n8n · Tickets criados e comentados via workflow</CardTitle>
          <CardDescription>Ações registradas pelos workflows n8n no Zoho Desk</CardDescription>
        </CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={n8nTicketSeries} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
              <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
              <Bar dataKey="criados" name="Tickets criados" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "ticket_events", "criados", "Tickets criados via n8n")} />
              <Bar dataKey="comentados" name="Comentários" fill="hsl(var(--accent))" radius={[6, 6, 0, 0]} className="cursor-pointer" onClick={(payload) => openDayDetail(payload, "ticket_events", "comentados", "Comentários via n8n")} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid xl:grid-cols-2 gap-6">
        {/* Top instances */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>Top instâncias</CardTitle>
            <CardDescription>Volume de mensagens por instância</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {topInstances.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem dados.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topInstances} layout="vertical" margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                  <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} width={120} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
                  <Bar dataKey="total" name="Mensagens" fill="hsl(var(--primary))" radius={[0, 6, 6, 0]} className="cursor-pointer" onClick={(payload) => openItemDetail(payload, { type: "messages", label: "Mensagens por instância" })} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* n8n actions */}
        <Card className="shadow-card">
          <CardHeader>
            <CardTitle>n8n · Operações por tipo</CardTitle>
            <CardDescription>Distribuição de sucesso e erros por ação</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {n8nActions.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem logs no período.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={n8nActions} layout="vertical" margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="action" stroke="hsl(var(--muted-foreground))" fontSize={11} width={110} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.4)" }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                  <Bar dataKey="sucesso" name="Sucesso" stackId="a" fill="hsl(var(--success))" className="cursor-pointer" onClick={(payload) => openItemDetail(payload, { type: "n8n", label: "Operações n8n por tipo" })} />
                  <Bar dataKey="erros" name="Erros" stackId="a" fill="hsl(var(--destructive))" radius={[0, 6, 6, 0]} className="cursor-pointer" onClick={(payload) => openItemDetail(payload, { type: "n8n", label: "Operações n8n por tipo" })} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Rule performance */}
      <Card className="shadow-card">
        <CardHeader>
          <CardTitle>Performance por regra</CardTitle>
          <CardDescription>Execuções totais, disparos e taxa de match por regra</CardDescription>
        </CardHeader>
        <CardContent>
          {byRule.length === 0 ? (
            <p className="text-sm text-muted-foreground py-12 text-center">Sem execuções de regras no período.</p>
          ) : (
            <div className="space-y-3">
              {byRule.map((r) => (
                <div key={r.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium truncate">{r.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      <span className="text-foreground font-semibold">{r.disparos}</span> / {r.execucoes}
                      <Badge variant="secondary" className="ml-2">{r.taxa.toFixed(0)}%</Badge>
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-gradient-hero transition-all" style={{ width: `${Math.min(100, r.taxa)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
