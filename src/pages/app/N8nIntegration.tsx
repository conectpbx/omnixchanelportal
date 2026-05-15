import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Plug, Loader2 } from "lucide-react";
import { toast } from "sonner";

export default function N8nIntegration() {
  const { organizationId, role } = useActiveOrg();
  const canManage = role === "owner" || role === "admin";
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [integration, setIntegration] = useState<any>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [isActive, setIsActive] = useState(true);

  const load = async () => {
    if (!organizationId) return;
    setLoading(true);
    const { data } = await supabase
      .from("n8n_integrations")
      .select("*")
      .eq("organization_id", organizationId)
      .maybeSingle();
    setIntegration(data);
    if (data) {
      setBaseUrl(data.base_url ?? "");
      setApiKey(data.api_key ?? "");
      setIsActive(Boolean(data.is_active));
    } else {
      setBaseUrl(""); setApiKey(""); setIsActive(true);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [organizationId]);

  const save = async () => {
    if (!organizationId) return;
    if (!baseUrl.trim() || !apiKey.trim()) return toast.error("Informe Base URL e API Key");
    setSaving(true);
    const payload = {
      organization_id: organizationId,
      base_url: baseUrl.trim().replace(/\/$/, ""),
      api_key: apiKey.trim(),
      is_active: isActive,
    };
    const { error } = integration
      ? await supabase.from("n8n_integrations").update(payload).eq("id", integration.id)
      : await supabase.from("n8n_integrations").insert(payload);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Credenciais n8n salvas");
    load();
  };

  const test = async () => {
    if (!organizationId) return;
    setTesting(true);
    const { data, error } = await supabase.functions.invoke("n8n-workflows", {
      body: { operation: "ping", organization_id: organizationId },
    });
    setTesting(false);
    if (error || (data as any)?.error) {
      return toast.error("Falha na conexão: " + (((data as any)?.error) ?? error?.message ?? "erro desconhecido"));
    }
    toast.success("Conexão com n8n OK");
  };

  const disconnect = async () => {
    if (!integration || !confirm("Remover credenciais n8n desta organização?")) return;
    const { error } = await supabase.from("n8n_integrations").delete().eq("id", integration.id);
    if (error) return toast.error(error.message);
    toast.success("Integração removida");
    load();
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Integração n8n</h1>
        <p className="text-muted-foreground mt-1">
          Cada organização usa sua própria instância n8n. Sem credenciais aqui, workflows e execuções não são carregados.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Carregando...</p>
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                {integration ? <CheckCircle2 className="h-5 w-5 text-success" /> : <Plug className="h-5 w-5" />}
                {integration ? "Conectado" : "Configurar credenciais"}
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Os dados ficam isolados — nenhuma outra organização tem acesso a esta instância n8n.
              </p>
            </div>
            {integration && <Badge variant={isActive ? "default" : "secondary"}>{isActive ? "ativo" : "inativo"}</Badge>}
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Base URL</Label>
              <Input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://n8n.suaempresa.com"
                disabled={!canManage}
              />
              <p className="text-xs text-muted-foreground mt-1">Sem barra no final. Ex.: https://n8n.suaempresa.com</p>
            </div>
            <div>
              <Label>API Key</Label>
              <Input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="n8n_api_..."
                disabled={!canManage}
              />
              <p className="text-xs text-muted-foreground mt-1">Gere em Settings → n8n API no seu n8n.</p>
            </div>
            <div className="flex items-center gap-3">
              <Switch checked={isActive} onCheckedChange={setIsActive} disabled={!canManage} id="n8n-active" />
              <Label htmlFor="n8n-active" className="cursor-pointer">Integração ativa</Label>
            </div>
            {canManage ? (
              <div className="flex flex-wrap justify-between gap-2 pt-2">
                <div className="flex gap-2">
                  {integration && <Button variant="ghost" onClick={disconnect}>Remover</Button>}
                  <Button variant="outline" onClick={test} disabled={testing || !integration}>
                    {testing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Testar conexão
                  </Button>
                </div>
                <Button onClick={save} disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Salvar
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Apenas owners e admins podem editar.</p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
