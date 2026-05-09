import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  AreaChart, Area, PieChart, Pie, Cell, Legend, RadialBarChart, RadialBar,
} from "recharts";
import { Activity, MessageSquare, Ticket, Zap, TrendingUp, TrendingDown, AlertCircle, CheckCircle2 } from "lucide-react";

type DaySeries = { day: string; date: string; mensagens: number; tickets: number; grupos: number; individuais: number };
type RuleSeries = { name: string; execucoes: number; disparos: number; taxa: number };
type N8nDaySeries = { day: string; sucesso: number; erros: number; execucoes: number; syncs: number };
type N8nTicketDaySeries = { day: string; criados: number; comentados: number };
type TicketEventRow = { event_type: string; created_at: string };
type N8nActionSeries = { action: string; sucesso: number; erros: number; total: number };
type WorkflowLog = { workflow_id: string | null; action: string; status: string; created_at: string };
type WorkflowRow = { id: string; name: string; is_active: boolean; n8n_workflow_id: string | null; last_synced_at: string | null; updated_at: string };
type MessageRow = { id: string; created_at: string; instance_id: string; is_group: boolean };
type TicketRow = { created_at: string; status: string; message_id: string | null };
type RuleExecutionRow = { rule_id: string; matched: boolean; executed_at: string; message_id: string | null };
type RuleRow = { id: string; name: string };
type InstanceOption = { id: string; name: string; instance_name: string };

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
  background: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 12,
  boxShadow: "0 10px 30px -10px hsl(222 47% 11% / .15)",
  fontSize: 12,
};

export default function Reports() {
  const { organizationId } = useActiveOrg();
  const [series, setSeries] = useState<DaySeries[]>([]);
  const [byRule, setByRule] = useState<RuleSeries[]>([]);
  const [n8nSeries, setN8nSeries] = useState<N8nDaySeries[]>([]);
  const [n8nActions, setN8nActions] = useState<N8nActionSeries[]>([]);
  const [workflowHealth, setWorkflowHealth] = useState<{ status: string; total: number; fill: string }[]>([]);
  const [n8nTicketSeries, setN8nTicketSeries] = useState<N8nTicketDaySeries[]>([]);
  const [instances, setInstances] = useState<InstanceOption[]>([]);
  const [topInstances, setTopInstances] = useState<{ name: string; total: number }[]>([]);
  const [ticketStatus, setTicketStatus] = useState<{ status: string; total: number; fill: string }[]>([]);
  const [totals, setTotals] = useState({ messages: 0, tickets: 0, n8nCreated: 0, n8nCommented: 0, ruleHits: 0, ruleTotal: 0, prevMessages: 0, prevTickets: 0 });
  const [instanceFilter, setInstanceFilter] = useState("all");
  const [conversationFilter, setConversationFilter] = useState("all");
  const [period, setPeriod] = useState("14");

  useEffect(() => {
    if (!organizationId) return;
    (async () => {
      const days = parseInt(period, 10);
      const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
      const prevSince = new Date(Date.now() - 2 * days * 24 * 3600 * 1000).toISOString();

      let msgQuery = supabase.from("evolution_messages").select("id, created_at, instance_id, is_group").eq("organization_id", organizationId).gte("created_at", since);
      if (instanceFilter !== "all") msgQuery = msgQuery.eq("instance_id", instanceFilter);
      if (conversationFilter !== "all") msgQuery = msgQuery.eq("is_group", conversationFilter === "groups");

      const [{ data: msgs }, { data: prevMsgs }, { data: tk }, { data: prevTk }, { data: execs }, { data: workflowLogs }, { data: workflows }, { data: inst }, { data: tEvents }] = await Promise.all([
        msgQuery,
        supabase.from("evolution_messages").select("id", { count: "exact", head: false }).eq("organization_id", organizationId).gte("created_at", prevSince).lt("created_at", since),
        supabase.from("zoho_tickets").select("created_at, status, message_id").eq("organization_id", organizationId).gte("created_at", since),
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
      setInstances(instanceList);

      // Daily aggregation
      const daysMap: Record<string, DaySeries> = {};
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        daysMap[key] = { day: key.slice(5), date: key, mensagens: 0, tickets: 0, grupos: 0, individuais: 0 };
      }
      messageRows.forEach((m) => {
        const k = (m.created_at as string).slice(0, 10);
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

      // n8n daily
      const n8nDays: Record<string, N8nDaySeries> = {};
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        n8nDays[key] = { day: key.slice(5), sucesso: 0, erros: 0, execucoes: 0, syncs: 0 };
      }
      const actionMap = new Map<string, N8nActionSeries>();
      logRows.forEach((log) => {
        const k = (log.created_at as string).slice(0, 10);
        if (n8nDays[k]) {
          if (log.status === "error") n8nDays[k].erros++;
          if (log.status === "success") n8nDays[k].sucesso++;
          if (log.action === "execute") n8nDays[k].execucoes++;
          if (log.action === "sync" || log.action === "import") n8nDays[k].syncs++;
        }
        const cur = actionMap.get(log.action) ?? { action: log.action, sucesso: 0, erros: 0, total: 0 };
        cur.total++;
        if (log.status === "error") cur.erros++;
        if (log.status === "success") cur.sucesso++;
        actionMap.set(log.action, cur);
      });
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
        ticketDays[key] = { day: key.slice(5), criados: 0, comentados: 0 };
      }
      let n8nCreated = 0, n8nCommented = 0;
      ((tEvents ?? []) as TicketEventRow[]).forEach((ev) => {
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
          return { name: i?.name || i?.instance_name || "—", total };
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
    })();
  }, [organizationId, instanceFilter, conversationFilter, period]);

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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard icon={MessageSquare} label="Mensagens" value={totals.messages.toLocaleString("pt-BR")} delta={messagesDelta} hint={`${totals.prevMessages.toLocaleString("pt-BR")} no período anterior`} tone="primary" />
        <KpiCard icon={Ticket} label="Tickets criados" value={totals.tickets.toLocaleString("pt-BR")} delta={ticketsDelta} hint={`Conversão ${conversionRate}%`} tone="accent" />
        <KpiCard icon={Zap} label="Eventos n8n" value={(totals.n8nCreated + totals.n8nCommented).toLocaleString("pt-BR")} hint={`${totals.n8nCreated} criados · ${totals.n8nCommented} comentários`} tone="success" />
        <KpiCard icon={Activity} label="Taxa de match" value={`${ruleMatchRate}%`} hint={`${totals.ruleHits}/${totals.ruleTotal} execuções`} tone="warning" />
      </div>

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
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
              <Area type="monotone" dataKey="mensagens" name="Mensagens" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#gradMsg)" />
              <Area type="monotone" dataKey="tickets" name="Tickets" stroke="hsl(var(--accent))" strokeWidth={2} fill="url(#gradTk)" />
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
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                <Bar dataKey="grupos" name="Grupos" stackId="a" fill="hsl(var(--primary))" radius={[0, 0, 0, 0]} />
                <Bar dataKey="individuais" name="Individuais" stackId="a" fill="hsl(var(--accent))" radius={[6, 6, 0, 0]} />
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
                  <Pie data={ticketStatus} dataKey="total" nameKey="status" cx="50%" cy="50%" innerRadius={50} outerRadius={85} paddingAngle={2}>
                    {ticketStatus.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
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
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                <Area type="monotone" dataKey="sucesso" name="Sucesso" stroke="hsl(var(--success))" strokeWidth={2} fill="url(#gradOk)" />
                <Area type="monotone" dataKey="erros" name="Erros" stroke="hsl(var(--destructive))" strokeWidth={2} fill="url(#gradErr)" />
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
                <Tooltip contentStyle={tooltipStyle} />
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
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
              <Bar dataKey="criados" name="Tickets criados" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} />
              <Bar dataKey="comentados" name="Comentários" fill="hsl(var(--accent))" radius={[6, 6, 0, 0]} />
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
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="total" name="Mensagens" fill="hsl(var(--primary))" radius={[0, 6, 6, 0]} />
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
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
                  <Bar dataKey="sucesso" name="Sucesso" stackId="a" fill="hsl(var(--success))" />
                  <Bar dataKey="erros" name="Erros" stackId="a" fill="hsl(var(--destructive))" radius={[0, 6, 6, 0]} />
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
