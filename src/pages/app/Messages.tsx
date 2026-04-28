import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MessageSquare, Users, User as UserIcon } from "lucide-react";

type InstanceOption = { id: string; name: string; instance_name: string };

export default function Messages() {
  const { organizationId } = useActiveOrg();
  const [items, setItems] = useState<any[]>([]);
  const [instances, setInstances] = useState<InstanceOption[]>([]);
  const [filter, setFilter] = useState("");
  const [instanceFilter, setInstanceFilter] = useState("all");
  const [conversationFilter, setConversationFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!organizationId) return;
    (async () => {
      setLoading(true);
      const { data } = await supabase.from("evolution_messages")
        .select("*").eq("organization_id", organizationId)
        .order("message_timestamp", { ascending: false }).limit(200);
      const { data: inst } = await supabase.from("evolution_instances")
        .select("id, name, instance_name").eq("organization_id", organizationId)
        .order("name", { ascending: true });
      setItems(data ?? []);
      setInstances((inst as InstanceOption[]) ?? []);
      setLoading(false);
    })();

    const ch = supabase.channel(`msgs:${organizationId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "evolution_messages", filter: `organization_id=eq.${organizationId}` },
        (p) => setItems((prev) => [p.new as any, ...prev].slice(0, 200))
      ).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [organizationId]);

  const filtered = items.filter((m) =>
    (instanceFilter === "all" || m.instance_id === instanceFilter) &&
    (conversationFilter === "all" || (conversationFilter === "groups" ? m.is_group : !m.is_group)) &&
    (!filter || (m.body ?? "").toLowerCase().includes(filter.toLowerCase()) ||
      (m.sender_name ?? "").toLowerCase().includes(filter.toLowerCase()) ||
      (m.group_name ?? "").toLowerCase().includes(filter.toLowerCase()))
  );

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Mensagens</h1>
        <p className="text-muted-foreground mt-1">Últimas 200 mensagens recebidas via Evolution API (atualização em tempo real).</p>
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_220px_220px]">
        <Input placeholder="Buscar por texto, autor ou grupo..." value={filter} onChange={(e) => setFilter(e.target.value)} />
        <Select value={instanceFilter} onValueChange={setInstanceFilter}>
          <SelectTrigger><SelectValue placeholder="Instância" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as instâncias</SelectItem>
            {instances.map((inst) => <SelectItem key={inst.id} value={inst.id}>{inst.name || inst.instance_name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={conversationFilter} onValueChange={setConversationFilter}>
          <SelectTrigger><SelectValue placeholder="Tipo" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Grupos e individuais</SelectItem>
            <SelectItem value="groups">Somente grupos</SelectItem>
            <SelectItem value="individual">Somente individuais</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <p className="p-6 text-muted-foreground text-sm">Carregando...</p>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center">
              <MessageSquare className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
              <p className="text-muted-foreground">Nenhuma mensagem ainda.</p>
            </div>
          ) : (
            <ul className="divide-y">
              {filtered.map((m) => (
                <li key={m.id} className="p-4 flex items-start gap-3 hover:bg-accent/30 transition">
                  <div className={`h-9 w-9 rounded-full grid place-items-center shrink-0 ${
                    m.is_group ? "bg-accent-soft text-accent" : "bg-primary-soft text-primary"
                  }`}>
                    {m.is_group ? <Users className="h-4 w-4" /> : <UserIcon className="h-4 w-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{m.sender_name || "—"}</span>
                      {m.is_group && <Badge variant="secondary" className="text-[10px]">{m.group_name || m.remote_jid}</Badge>}
                      {m.from_me && <Badge variant="outline" className="text-[10px]">enviada</Badge>}
                    </div>
                    <p className="text-sm text-foreground/90 mt-0.5 break-words">{m.body || <em className="text-muted-foreground">(sem texto — {m.message_type})</em>}</p>
                  </div>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(m.message_timestamp).toLocaleString("pt-BR")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
