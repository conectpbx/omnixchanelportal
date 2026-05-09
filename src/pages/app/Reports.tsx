import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line } from "recharts";

type DaySeries = { day: string; mensagens: number; tickets: number };
type RuleSeries = { name: string; execucoes: number; disparos: number };
type N8nDaySeries = { day: string; sucesso: number; erros: number; execucoes: number; syncs: number };
type N8nTicketDaySeries = { day: string; criados: number; comentados: number };
type TicketEventRow = { event_type: string; created_at: string };
type N8nActionSeries = { action: string; sucesso: number; erros: number; total: number };
type WorkflowHealthSeries = { status: string; total: number };
type WorkflowLog = { workflow_id: string | null; action: string; status: string; created_at: string };
type WorkflowRow = { id: string; name: string; is_active: boolean; n8n_workflow_id: string | null; last_synced_at: string | null; updated_at: string };
type MessageRow = { id: string; created_at: string; instance_id: string; is_group: boolean };
type TicketRow = { created_at: string; status: string; message_id: string | null };
type RuleExecutionRow = { rule_id: string; matched: boolean; executed_at: string; message_id: string | null };
type RuleRow = { id: string; name: string };
type InstanceOption = { id: string; name: string; instance_name: string };

export default function Reports() {
  const { organizationId } = useActiveOrg();
  const [series, setSeries] = useState<DaySeries[]>([]);
  const [byRule, setByRule] = useState<RuleSeries[]>([]);
  const [n8nSeries, setN8nSeries] = useState<N8nDaySeries[]>([]);
  const [n8nActions, setN8nActions] = useState<N8nActionSeries[]>([]);
  const [workflowHealth, setWorkflowHealth] = useState<WorkflowHealthSeries[]>([]);
  const [n8nTicketSeries, setN8nTicketSeries] = useState<N8nTicketDaySeries[]>([]);
  const [instances, setInstances] = useState<InstanceOption[]>([]);
  const [instanceFilter, setInstanceFilter] = useState("all");
  const [conversationFilter, setConversationFilter] = useState("all");

  useEffect(() => {
    if (!organizationId) return;
    (async () => {
      const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
      let msgQuery = supabase.from("evolution_messages").select("id, created_at, instance_id, is_group").eq("organization_id", organizationId).gte("created_at", since);
      if (instanceFilter !== "all") msgQuery = msgQuery.eq("instance_id", instanceFilter);
      if (conversationFilter !== "all") msgQuery = msgQuery.eq("is_group", conversationFilter === "groups");
      const [{ data: msgs }, { data: tk }, { data: execs }, { data: workflowLogs }, { data: workflows }, { data: inst }, { data: tEvents }] = await Promise.all([
        msgQuery,
        supabase.from("zoho_tickets").select("created_at, status, message_id").eq("organization_id", organizationId).gte("created_at", since),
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
      setInstances((inst as InstanceOption[]) ?? []);

      // Aggregate by day
      const days: Record<string, { day: string; mensagens: number; tickets: number }> = {};
      for (let i = 13; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        days[key] = { day: key.slice(5), mensagens: 0, tickets: 0 };
      }
      messageRows.forEach((m) => {
        const k = (m.created_at as string).slice(0, 10);
        if (days[k]) days[k].mensagens++;
      });
      ticketRows.forEach((t) => {
        const k = (t.created_at as string).slice(0, 10);
        if (days[k]) days[k].tickets++;
      });
      setSeries(Object.values(days));

      const n8nDays: Record<string, { day: string; sucesso: number; erros: number; execucoes: number; syncs: number }> = {};
      for (let i = 13; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        n8nDays[key] = { day: key.slice(5), sucesso: 0, erros: 0, execucoes: 0, syncs: 0 };
      }
      const actionMap = new Map<string, { action: string; sucesso: number; erros: number; total: number }>();
      logRows.forEach((log) => {
        const k = (log.created_at as string).slice(0, 10);
        if (n8nDays[k]) {
          if (log.status === "error") n8nDays[k].erros++;
          if (log.status === "success") n8nDays[k].sucesso++;
          if (log.action === "execute") n8nDays[k].execucoes++;
          if (log.action === "sync" || log.action === "import") n8nDays[k].syncs++;
        }
        const current = actionMap.get(log.action) ?? { action: log.action, sucesso: 0, erros: 0, total: 0 };
        current.total++;
        if (log.status === "error") current.erros++;
        if (log.status === "success") current.sucesso++;
        actionMap.set(log.action, current);
      });
      setN8nSeries(Object.values(n8nDays));
      setN8nActions(Array.from(actionMap.values()).sort((a, b) => b.total - a.total));
      setWorkflowHealth([
        { status: "Ativos", total: workflowRows.filter((w) => w.is_active).length },
        { status: "Inativos", total: workflowRows.filter((w) => !w.is_active).length },
        { status: "Sincronizados", total: workflowRows.filter((w) => w.n8n_workflow_id && w.last_synced_at && new Date(w.last_synced_at) >= new Date(w.updated_at)).length },
        { status: "Pendentes", total: workflowRows.filter((w) => !w.n8n_workflow_id || !w.last_synced_at || new Date(w.updated_at) > new Date(w.last_synced_at)).length },
      ]);

      const ticketDays: Record<string, N8nTicketDaySeries> = {};
      for (let i = 13; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        ticketDays[key] = { day: key.slice(5), criados: 0, comentados: 0 };
      }
      ((tEvents ?? []) as TicketEventRow[]).forEach((ev) => {
        const k = (ev.created_at as string).slice(0, 10);
        if (!ticketDays[k]) return;
        if (ev.event_type === "n8n_created") ticketDays[k].criados++;
        else if (ev.event_type === "n8n_commented") ticketDays[k].comentados++;
      });
      setN8nTicketSeries(Object.values(ticketDays));

      // By rule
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
      setByRule(rules.map((r) => ({
        name: r.name,
        execucoes: rmap.get(r.id)!.total,
        disparos: rmap.get(r.id)!.matched,
      })));
    })();
  }, [organizationId, instanceFilter, conversationFilter]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Relatórios</h1>
        <p className="text-muted-foreground mt-1">Últimos 14 dias.</p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Select value={instanceFilter} onValueChange={setInstanceFilter}>
          <SelectTrigger><SelectValue placeholder="Instância" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as instâncias</SelectItem>
            {instances.map((inst) => <SelectItem key={inst.id} value={inst.id}>{inst.name || inst.instance_name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={conversationFilter} onValueChange={setConversationFilter}>
          <SelectTrigger><SelectValue placeholder="Tipo de conversa" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Grupos e individuais</SelectItem>
            <SelectItem value="groups">Somente grupos</SelectItem>
            <SelectItem value="individual">Somente individuais</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardHeader><CardTitle>Mensagens vs Tickets criados</CardTitle></CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={12} />
              <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
              <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
              <Bar dataKey="mensagens" fill="hsl(var(--primary))" radius={[4,4,0,0]} />
              <Bar dataKey="tickets" fill="hsl(var(--accent))" radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader><CardTitle>n8n · Sucesso, erros e execução</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={n8nSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                <Line type="monotone" dataKey="sucesso" stroke="hsl(var(--success))" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="erros" stroke="hsl(var(--destructive))" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="execucoes" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>n8n · Saúde dos workflows</CardTitle></CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={workflowHealth}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="status" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis allowDecimals={false} stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                <Bar dataKey="total" fill="hsl(var(--accent))" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>n8n · Operações por tipo</CardTitle></CardHeader>
        <CardContent className="h-72">
          {n8nActions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem logs de workflows n8n no período.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={n8nActions} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis type="number" allowDecimals={false} stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis type="category" dataKey="action" stroke="hsl(var(--muted-foreground))" fontSize={12} width={110} />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                <Bar dataKey="sucesso" stackId="a" fill="hsl(var(--success))" radius={[0,0,0,0]} />
                <Bar dataKey="erros" stackId="a" fill="hsl(var(--destructive))" radius={[0,4,4,0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>n8n · Tickets criados e comentados (via workflow)</CardTitle></CardHeader>
        <CardContent className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={n8nTicketSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" fontSize={12} />
              <YAxis allowDecimals={false} stroke="hsl(var(--muted-foreground))" fontSize={12} />
              <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
              <Bar dataKey="criados" name="Tickets criados via n8n" fill="hsl(var(--primary))" radius={[4,4,0,0]} />
              <Bar dataKey="comentados" name="Tickets comentados via n8n" fill="hsl(var(--accent))" radius={[4,4,0,0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Performance por regra</CardTitle></CardHeader>
        <CardContent className="h-72">
          {byRule.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sem dados.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byRule} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={12} />
                <YAxis type="category" dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} width={120} />
                <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
                <Bar dataKey="execucoes" fill="hsl(var(--muted-foreground))" radius={[0,4,4,0]} />
                <Bar dataKey="disparos" fill="hsl(var(--primary))" radius={[0,4,4,0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
