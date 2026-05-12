import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

export default function Logs() {
  const { organizationId } = useActiveOrg();
  const [items, setItems] = useState<any[]>([]);
  const [level, setLevel] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (showSpinner = false) => {
    if (!organizationId) return;
    if (showSpinner) setLoading(true);
    let q = supabase.from("event_logs").select("*").eq("organization_id", organizationId)
      .order("created_at", { ascending: false }).limit(300);
    if (level !== "all") q = q.eq("level", level as any);
    const { data } = await q;
    setItems(data ?? []);
    setLoading(false);
  }, [organizationId, level]);

  useEffect(() => { void load(true); }, [load]);
  useAutoRefresh(() => load(false), 15000, !!organizationId);

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Logs de eventos</h1>
          <p className="text-muted-foreground mt-1">Auditoria completa de tudo que acontece no sistema.</p>
        </div>
        <Select value={level} onValueChange={setLevel}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="info">Info</SelectItem>
            <SelectItem value="warning">Aviso</SelectItem>
            <SelectItem value="error">Erro</SelectItem>
            <SelectItem value="critical">Crítico</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? <p className="p-6 text-sm text-muted-foreground">Carregando...</p>
            : items.length === 0 ? <p className="p-6 text-sm text-muted-foreground">Nenhum evento.</p>
            : (
              <ul className="divide-y">
                {items.map((l) => (
                  <li key={l.id} className="p-4 flex items-start gap-3">
                    <Badge variant={
                      l.level === "critical" ? "destructive" :
                      l.level === "error" ? "destructive" :
                      l.level === "warning" ? "secondary" : "outline"
                    }>{l.level}</Badge>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium">{l.action} <span className="text-muted-foreground font-normal">· {l.source}</span></div>
                      <div className="text-xs text-muted-foreground break-words">{l.message}</div>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{new Date(l.created_at).toLocaleString("pt-BR")}</span>
                  </li>
                ))}
              </ul>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
