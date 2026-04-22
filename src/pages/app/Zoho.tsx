import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, ExternalLink, Settings2 } from "lucide-react";
import { toast } from "sonner";

const SUPABASE_URL = "https://nskpveerajjeyafcxobq.supabase.co";

export default function Zoho() {
  const { organizationId } = useActiveOrg();
  const [integration, setIntegration] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [dc, setDc] = useState("com");
  const [zohoOrgId, setZohoOrgId] = useState("");
  const [defaultDept, setDefaultDept] = useState("");
  const [clientId, setClientId] = useState("");

  const load = async () => {
    if (!organizationId) return;
    setLoading(true);
    const { data } = await supabase.from("zoho_integrations").select("*").eq("organization_id", organizationId).maybeSingle();
    setIntegration(data);
    if (data) { setDc(data.data_center); setZohoOrgId(data.org_id); setDefaultDept(data.default_department_id ?? ""); }
    setLoading(false);
  };

  useEffect(() => { load(); }, [organizationId]);

  const startOAuth = () => {
    if (!clientId.trim() || !zohoOrgId.trim()) {
      return toast.error("Informe o Zoho Client ID e o Org ID");
    }
    const redirectUri = `${SUPABASE_URL}/functions/v1/zoho-oauth-callback`;
    const state = `${organizationId}:${dc}:${zohoOrgId}`;
    const scope = "Desk.tickets.ALL,Desk.contacts.ALL,Desk.basic.READ";
    const url = `https://accounts.zoho.${dc}/oauth/v2/auth?` + new URLSearchParams({
      response_type: "code",
      client_id: clientId.trim(),
      scope,
      redirect_uri: redirectUri,
      access_type: "offline",
      prompt: "consent",
      state,
    });
    window.open(url, "_blank", "width=600,height=750");
  };

  const saveDefaults = async () => {
    if (!integration) return;
    const { error } = await supabase.from("zoho_integrations").update({
      default_department_id: defaultDept || null,
    }).eq("id", integration.id);
    if (error) return toast.error(error.message);
    toast.success("Configurações salvas");
    load();
  };

  const disconnect = async () => {
    if (!integration || !confirm("Desconectar integração Zoho?")) return;
    await supabase.from("zoho_integrations").delete().eq("id", integration.id);
    toast.success("Desconectado");
    load();
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Integração Zoho Desk</h1>
        <p className="text-muted-foreground mt-1">Conecte sua conta Zoho via OAuth para abertura automática de tickets.</p>
      </div>

      {loading ? <p className="text-sm text-muted-foreground">Carregando...</p> : integration ? (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-success" /> Conectado</CardTitle>
              <p className="text-sm text-muted-foreground mt-1">Data center: {integration.data_center} · Org ID: {integration.org_id}</p>
            </div>
            <Badge variant="default">ativo</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Departamento padrão (Zoho Department ID)</Label>
              <Input value={defaultDept} onChange={(e) => setDefaultDept(e.target.value)} placeholder="Ex: 187000000006907" />
              <p className="text-xs text-muted-foreground mt-1">Encontre em Zoho Desk → Setup → Departments.</p>
            </div>
            <div className="flex justify-between">
              <Button variant="ghost" onClick={disconnect}>Desconectar</Button>
              <Button onClick={saveDefaults}>Salvar</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Settings2 className="h-5 w-5" /> Conectar via OAuth</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-primary-soft p-4 text-sm text-foreground/90">
              <p className="font-medium mb-2">Antes de começar:</p>
              <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
                <li>Crie um Self-Client em <a className="text-primary underline" href="https://api-console.zoho.com" target="_blank" rel="noreferrer">api-console.zoho.com</a></li>
                <li>Adicione o Redirect URI: <code className="bg-background px-1 rounded">{SUPABASE_URL}/functions/v1/zoho-oauth-callback</code></li>
                <li>Configure os secrets <code>ZOHO_CLIENT_ID</code> e <code>ZOHO_CLIENT_SECRET</code> no backend (super admin)</li>
              </ol>
            </div>
            <div className="grid md:grid-cols-3 gap-4">
              <div>
                <Label>Data center</Label>
                <Select value={dc} onValueChange={setDc}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="com">.com (US)</SelectItem>
                    <SelectItem value="eu">.eu (Europa)</SelectItem>
                    <SelectItem value="in">.in (Índia)</SelectItem>
                    <SelectItem value="com.au">.com.au (Austrália)</SelectItem>
                    <SelectItem value="jp">.jp (Japão)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Zoho Org ID</Label><Input value={zohoOrgId} onChange={(e) => setZohoOrgId(e.target.value)} placeholder="123456789" /></div>
              <div><Label>Client ID (apenas para iniciar)</Label><Input value={clientId} onChange={(e) => setClientId(e.target.value)} /></div>
            </div>
            <Button onClick={startOAuth}><ExternalLink className="mr-2 h-4 w-4" /> Autorizar com Zoho</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
