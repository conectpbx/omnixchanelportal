import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Copy, Check, Globe, Webhook, Workflow, Server } from "lucide-react";
import { toast } from "sonner";

const STORAGE_KEY = "ch.systemEndpoints";

type Stored = {
  n8nBaseUrl?: string;
  evolutionWebhookCustom?: string;
  notes?: string;
};

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => {
        navigator.clipboard.writeText(value);
        setCopied(true);
        toast.success("Copiado");
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
    </Button>
  );
}

function EndpointRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs uppercase tracking-wide text-muted-foreground">{label}</Label>
        <CopyButton value={value} />
      </div>
      <code className="block text-xs font-mono break-all text-foreground">{value}</code>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default function SystemEndpoints() {
  const projectId = import.meta.env.VITE_SUPABASE_PROJECT_ID as string;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;

  const fnBase = useMemo(() => `${supabaseUrl}/functions/v1`, [supabaseUrl]);

  const initial: Stored = (() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch { return {}; }
  })();
  const [stored, setStored] = useState<Stored>(initial);

  const save = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    toast.success("Configurações salvas localmente");
  };

  const endpoints = [
    { label: "Webhook Evolution API", value: `${fnBase}/evolution-webhook`, hint: "Configure no painel Evolution para receber mensagens. Adicione ?token=<webhook_token> da instância." },
    { label: "Polling Evolution", value: `${fnBase}/evolution-poll`, hint: "Endpoint de polling para sincronizar mensagens periodicamente." },
    { label: "Proxy Evolution", value: `${fnBase}/evolution-proxy`, hint: "Proxy autenticado para chamadas administrativas à Evolution API." },
    { label: "n8n · Eventos de ticket", value: `${fnBase}/n8n-ticket-event`, hint: "Endpoint para o n8n marcar tickets como criados/comentados. Header: x-n8n-token." },
    { label: "n8n · Sync de workflows", value: `${fnBase}/n8n-workflows`, hint: "Sincronização bidirecional de workflows com a instância n8n." },
    { label: "Worker de filas", value: `${fnBase}/queue-worker`, hint: "Processa jobs em background (regras, criação de tickets Zoho, etc.)." },
    { label: "Zoho · OAuth callback", value: `${fnBase}/zoho-oauth-callback`, hint: "Use como Redirect URI ao registrar o app no Zoho Developer Console." },
    { label: "Promover super admin", value: `${fnBase}/promote-super-admin`, hint: "Endpoint administrativo restrito." },
    { label: "Adicionar membro", value: `${fnBase}/add-organization-member`, hint: "Convida usuários para uma organização." },
    { label: "Criar usuário", value: `${fnBase}/create-user`, hint: "Cria usuários (uso administrativo)." },
  ];

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
          <Server className="h-3.5 w-3.5" />
          <span>Plataforma</span>
          <span>›</span>
          <span>Endpoints do sistema</span>
          <Badge variant="outline" className="ml-2">super admin</Badge>
        </div>
        <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Endpoints do sistema</h1>
        <p className="text-muted-foreground mt-1">Visão consolidada das URLs de integração da plataforma. Restrita a super usuários.</p>
      </div>

      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Globe className="h-4 w-4" /> Identificação do projeto</CardTitle>
          <CardDescription>Dados básicos do backend gerenciado.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <EndpointRow label="Project ID" value={projectId} />
          <EndpointRow label="Backend URL" value={supabaseUrl} />
        </CardContent>
      </Card>

      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Webhook className="h-4 w-4" /> Endpoints de integração</CardTitle>
          <CardDescription>URLs públicas das funções de borda. Use para configurar webhooks externos (Evolution API, n8n, Zoho).</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          {endpoints.map((e) => <EndpointRow key={e.label} {...e} />)}
        </CardContent>
      </Card>

      <Card className="shadow-card">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Workflow className="h-4 w-4" /> Configurações personalizadas</CardTitle>
          <CardDescription>URLs e notas usadas pelo super usuário em integrações externas. Persistidas localmente neste navegador.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Base URL do n8n (instância externa)</Label>
            <Input
              value={stored.n8nBaseUrl ?? ""}
              onChange={(e) => setStored({ ...stored, n8nBaseUrl: e.target.value })}
              placeholder="https://n8n.suaempresa.com"
            />
            <p className="text-xs text-muted-foreground mt-1">Para alterar definitivamente o N8N_BASE_URL usado pelas funções, atualize o secret correspondente no backend.</p>
          </div>
          <div>
            <Label>Webhook Evolution customizado</Label>
            <Input
              value={stored.evolutionWebhookCustom ?? ""}
              onChange={(e) => setStored({ ...stored, evolutionWebhookCustom: e.target.value })}
              placeholder="https://..."
            />
          </div>
          <div>
            <Label>Notas operacionais</Label>
            <Textarea
              rows={4}
              value={stored.notes ?? ""}
              onChange={(e) => setStored({ ...stored, notes: e.target.value })}
              placeholder="Observações sobre os endpoints, contatos, próximos passos..."
            />
          </div>
          <div className="flex justify-end">
            <Button onClick={save}>Salvar configurações</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
