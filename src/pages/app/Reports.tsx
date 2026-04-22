import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

export default function Reports() {
  const { organizationId } = useActiveOrg();
  const [series, setSeries] = useState<any[]>([]);
  const [byRule, setByRule] = useState<any[]>([]);

  useEffect(() => {
    if (!organizationId) return;
    (async () => {
      const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
      const [{ data: msgs }, { data: tk }, { data: execs }] = await Promise.all([
        supabase.from("evolution_messages").select("created_at").eq("organization_id", organizationId).gte("created_at", since),
        supabase.from("zoho_tickets").select("created_at, status").eq("organization_id", organizationId).gte("created_at", since),
        supabase.from("rule_executions").select("rule_id, matched, executed_at").eq("organization_id", organizationId).gte("executed_at", since),
      ]);

      // Aggregate by day
      const days: Record<string, { day: string; mensagens: number; tickets: number }> = {};
      for (let i = 13; i >= 0; i--) {
        const d = new Date(); d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        days[key] = { day: key.slice(5), mensagens: 0, tickets: 0 };
      }
      (msgs ?? []).forEach((m: any) => {
        const k = (m.created_at as string).slice(0, 10);
        if (days[k]) days[k].mensagens++;
      });
      (tk ?? []).forEach((t: any) => {
        const k = (t.created_at as string).slice(0, 10);
        if (days[k]) days[k].tickets++;
      });
      setSeries(Object.values(days));

      // By rule
      const rmap = new Map<string, { matched: number; total: number }>();
      (execs ?? []).forEach((e: any) => {
        const cur = rmap.get(e.rule_id) ?? { matched: 0, total: 0 };
        cur.total++;
        if (e.matched) cur.matched++;
        rmap.set(e.rule_id, cur);
      });
      const ruleIds = Array.from(rmap.keys());
      const rules = ruleIds.length
        ? (await supabase.from("automation_rules").select("id, name").in("id", ruleIds)).data ?? []
        : [];
      setByRule(rules.map((r: any) => ({
        name: r.name,
        execucoes: rmap.get(r.id)!.total,
        disparos: rmap.get(r.id)!.matched,
      })));
    })();
  }, [organizationId]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Relatórios</h1>
        <p className="text-muted-foreground mt-1">Últimos 14 dias.</p>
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
