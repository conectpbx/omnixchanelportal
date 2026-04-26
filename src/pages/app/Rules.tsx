import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Workflow } from "lucide-react";
import { toast } from "sonner";

export default function Rules() {
  const { organizationId } = useActiveOrg();
  const [rules, setRules] = useState<any[]>([]);
  const [instances, setInstances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [matchType, setMatchType] = useState<"any_keyword" | "all_keywords" | "regex">("any_keyword");
  const [instanceId, setInstanceId] = useState<string>("");

  const load = async () => {
    if (!organizationId) return;
    setLoading(true);
    const [r, i] = await Promise.all([
      supabase.from("automation_rules").select("*").eq("organization_id", organizationId).order("created_at", { ascending: false }),
      supabase.from("evolution_instances").select("id, name").eq("organization_id", organizationId),
    ]);
    setRules(r.data ?? []);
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
    const actions = [{
      type: "create_ticket",
      integration: "zoho",
      subject: String(fd.get("subject") ?? "").trim() || "Mensagem WhatsApp: {sender_name}",
      priority: String(fd.get("priority") ?? "Medium"),
      departmentId: String(fd.get("dept") ?? "").trim() || null,
    }];

    if (!keywords.length) return toast.error("Adicione ao menos uma palavra-chave");

    const { error } = await supabase.from("automation_rules").insert({
      organization_id: organizationId!,
      name: String(fd.get("name") ?? "").trim(),
      description: String(fd.get("description") ?? "").trim() || null,
      instance_id: instanceId || null,
      group_jids: groups,
      match_type: matchType,
      keywords,
      case_sensitive: fd.get("case_sensitive") === "on",
      ticket_subject_template: String(fd.get("subject") ?? "").trim() || "Mensagem WhatsApp: {sender_name}",
      ticket_priority: String(fd.get("priority") ?? "Medium"),
      zoho_department_id: String(fd.get("dept") ?? "").trim() || null,
      trigger_name: "message_received",
      conditions,
      actions,
    } as any);
    if (error) return toast.error(error.message);
    toast.success("Regra criada");
    setOpen(false);
    setInstanceId("");
    setMatchType("any_keyword");
    load();
  };

  const toggle = async (id: string, val: boolean) => {
    await supabase.from("automation_rules").update({ is_active: val }).eq("id", id);
    load();
  };
  const remove = async (id: string) => {
    if (!confirm("Remover regra?")) return;
    await supabase.from("automation_rules").delete().eq("id", id);
    load();
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Regras de automação</h1>
          <p className="text-muted-foreground mt-1">Quando uma mensagem corresponder, um ticket é criado no Zoho Desk.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" /> Nova regra</Button></DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader><DialogTitle>Nova regra</DialogTitle></DialogHeader>
            <form onSubmit={onCreate} className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <div><Label>Nome</Label><Input name="name" required maxLength={80} /></div>
                <div>
                  <Label>Instância</Label>
                    <Select value={instanceId || "__all__"} onValueChange={(v) => setInstanceId(v === "__all__" ? "" : v)}>
                    <SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">Todas</SelectItem>
                      {instances.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div><Label>Descrição</Label><Input name="description" maxLength={200} /></div>
              <div>
                <Label>Grupos (JIDs, separados por vírgula ou linha) — vazio = todos</Label>
                <Textarea name="groups" placeholder="120363xxxxxxxxx@g.us" rows={2} />
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <Label>Tipo de correspondência</Label>
                  <Select value={matchType} onValueChange={(v: any) => setMatchType(v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any_keyword">Qualquer palavra</SelectItem>
                      <SelectItem value="all_keywords">Todas as palavras</SelectItem>
                      <SelectItem value="regex">Regex</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-2">
                  <Switch id="cs" name="case_sensitive" />
                  <Label htmlFor="cs">Diferenciar maiúsculas/minúsculas</Label>
                </div>
              </div>
              <div>
                <Label>Palavras-chave (separadas por vírgula)</Label>
                <Input name="keywords" placeholder="urgente, suporte, problema" required />
              </div>
              <div className="border-t pt-4">
                <p className="font-medium text-sm mb-3">Ação: criar ticket no Zoho Desk</p>
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <Label>Departamento (opcional)</Label>
                    <Input name="dept" placeholder="ID do departamento Zoho" />
                  </div>
                  <div>
                    <Label>Prioridade</Label>
                    <Select name="priority" defaultValue="Medium">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Low">Baixa</SelectItem>
                        <SelectItem value="Medium">Média</SelectItem>
                        <SelectItem value="High">Alta</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="mt-3">
                  <Label>Assunto do ticket (template)</Label>
                  <Input name="subject" defaultValue="WhatsApp: {sender_name}" />
                  <p className="text-xs text-muted-foreground mt-1">Variáveis: {"{sender_name}, {group_name}, {body}"}</p>
                </div>
              </div>
              <DialogFooter><Button type="submit">Criar regra</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? <p className="text-sm text-muted-foreground">Carregando...</p>
        : rules.length === 0 ? (
          <Card><CardContent className="py-12 text-center">
            <Workflow className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
            <p className="text-muted-foreground">Nenhuma regra criada.</p>
          </CardContent></Card>
        ) : (
        <div className="space-y-3">
          {rules.map((r) => (
            <Card key={r.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    {r.name}
                    <Badge variant={r.is_active ? "default" : "secondary"}>{r.is_active ? "ativa" : "inativa"}</Badge>
                  </CardTitle>
                  {r.description && <p className="text-sm text-muted-foreground mt-1">{r.description}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={r.is_active} onCheckedChange={(v) => toggle(r.id, v)} />
                  <Button size="icon" variant="ghost" onClick={() => remove(r.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground space-y-1">
                <div><strong>Trigger:</strong> {r.trigger_name ?? "message_received"} · <strong>Condições:</strong> {(r.conditions?.length ?? 0) || r.keywords?.length || 0}</div>
                <div><strong>Match legado:</strong> {r.match_type} · <strong>Palavras:</strong> {r.keywords?.join(", ")}</div>
                {r.group_jids?.length > 0 && <div><strong>Grupos:</strong> {r.group_jids.join(", ")}</div>}
                <div><strong>Ações:</strong> {(r.actions ?? [{ type: "create_ticket" }]).map((a: any) => a.type).join(", ")}</div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
