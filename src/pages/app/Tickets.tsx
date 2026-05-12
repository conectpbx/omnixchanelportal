import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Ticket as TicketIcon } from "lucide-react";

export default function Tickets() {
  const { organizationId } = useActiveOrg();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (showSpinner = false) => {
    if (!organizationId) return;
    if (showSpinner) setLoading(true);
    const { data } = await supabase.from("zoho_tickets")
      .select("*").eq("organization_id", organizationId)
      .order("created_at", { ascending: false }).limit(200);
    setItems(data ?? []);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => { void load(true); }, [load]);
  useAutoRefresh(() => load(false), 20000, !!organizationId);

  useEffect(() => {
    if (!organizationId) return;
    const ch = supabase.channel(`tickets:${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "zoho_tickets", filter: `organization_id=eq.${organizationId}` },
        () => { void load(false); }
      ).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [organizationId, load]);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Tickets Zoho</h1>
        <p className="text-muted-foreground mt-1">Tickets gerados automaticamente pelas regras.</p>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? <p className="p-6 text-sm text-muted-foreground">Carregando...</p>
            : items.length === 0 ? (
              <div className="p-12 text-center">
                <TicketIcon className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <p className="text-muted-foreground">Nenhum ticket criado ainda.</p>
              </div>
            ) : (
              <ul className="divide-y">
                {items.map((t) => (
                  <li key={t.id} className="p-4 flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {t.zoho_ticket_number && <Badge variant="outline">#{t.zoho_ticket_number}</Badge>}
                        <Badge variant={t.status === "created" ? "default" : t.status === "failed" ? "destructive" : "secondary"}>{t.status}</Badge>
                      </div>
                      <p className="font-medium mt-1">{t.subject}</p>
                      {t.error_message && <p className="text-xs text-destructive mt-1">{t.error_message}</p>}
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{new Date(t.created_at).toLocaleString("pt-BR")}</span>
                  </li>
                ))}
              </ul>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
