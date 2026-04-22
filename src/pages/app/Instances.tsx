import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus, Copy, Trash2, Webhook } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

const SUPABASE_URL = "https://nskpveerajjeyafcxobq.supabase.co";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  instance_name: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9_-]+$/, "Apenas letras, números, _ e -"),
  base_url: z.string().trim().url(),
  api_key: z.string().trim().min(8).max(500),
});

export default function Instances() {
  const { organizationId } = useActiveOrg();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    if (!organizationId) return;
    setLoading(true);
    const { data } = await supabase.from("evolution_instances")
      .select("*").eq("organization_id", organizationId).order("created_at", { ascending: false });
    setItems(data ?? []);
    setLoading(false);
  };

  useEffect(() => { load(); }, [organizationId]);

  const onCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parsed = schema.safeParse({
      name: fd.get("name"), instance_name: fd.get("instance_name"),
      base_url: fd.get("base_url"), api_key: fd.get("api_key"),
    });
    if (!parsed.success) return toast.error(parsed.error.errors[0].message);
    setSubmitting(true);
    const { error } = await supabase.from("evolution_instances").insert([{
      organization_id: organizationId!,
      name: parsed.data.name,
      instance_name: parsed.data.instance_name,
      base_url: parsed.data.base_url,
      api_key: parsed.data.api_key,
    }]);
    setSubmitting(false);
    if (error) return toast.error(error.message);
    toast.success("Instância criada");
    setOpen(false);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Remover esta instância?")) return;
    const { error } = await supabase.from("evolution_instances").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Removida");
    load();
  };

  const copyWebhook = (token: string) => {
    const url = `${SUPABASE_URL}/functions/v1/evolution-webhook?token=${token}`;
    navigator.clipboard.writeText(url);
    toast.success("Webhook copiado");
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Instâncias Evolution</h1>
          <p className="text-muted-foreground mt-1">Gerencie suas conexões com a Evolution API.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="mr-2 h-4 w-4" /> Nova instância</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Nova instância Evolution</DialogTitle></DialogHeader>
            <form onSubmit={onCreate} className="space-y-4">
              <div><Label>Nome amigável</Label><Input name="name" required maxLength={80} /></div>
              <div><Label>Instance name (Evolution)</Label><Input name="instance_name" required maxLength={80} /></div>
              <div><Label>Base URL</Label><Input name="base_url" type="url" placeholder="https://evolution.seudominio.com" required /></div>
              <div><Label>API Key</Label><Input name="api_key" type="password" required /></div>
              <DialogFooter>
                <Button type="submit" disabled={submitting}>{submitting ? "Salvando..." : "Criar"}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {loading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : items.length === 0 ? (
        <Card><CardContent className="py-12 text-center">
          <Webhook className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground">Nenhuma instância configurada ainda.</p>
        </CardContent></Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {items.map((it) => (
            <Card key={it.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">{it.name}</CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">{it.instance_name} · {it.base_url}</p>
                </div>
                <Badge variant={it.status === "connected" ? "default" : "secondary"}>{it.status}</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <Label className="text-xs">Webhook URL (cole na Evolution)</Label>
                  <div className="flex gap-2 mt-1">
                    <Input readOnly value={`${SUPABASE_URL}/functions/v1/evolution-webhook?token=${it.webhook_token}`} className="font-mono text-xs" />
                    <Button size="icon" variant="outline" onClick={() => copyWebhook(it.webhook_token)}><Copy className="h-4 w-4" /></Button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button size="sm" variant="ghost" onClick={() => remove(it.id)}>
                    <Trash2 className="h-4 w-4 mr-1" /> Remover
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
