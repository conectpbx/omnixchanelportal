import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { invokeEdgeFunction } from "@/lib/edge-functions";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Plus, Trash2, Smartphone, QrCode, RefreshCw, LogOut, Loader2, Plug, CheckCircle2, XCircle, DownloadCloud } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  instance_name: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9_-]+$/, "Apenas letras, números, _ e -"),
  base_url: z.string().trim().url(),
  api_key: z.string().trim().min(8).max(500),
  poll_interval_sec: z.coerce.number().int().min(10).max(300),
});

type Instance = {
  id: string;
  name: string;
  instance_name: string;
  base_url: string;
  status: string;
  poll_interval_sec: number;
  last_polled_at: string | null;
  qr_code: string | null;
  last_seen_at: string | null;
  profile_name: string | null;
  owner_jid: string | null;
  profile_picture_url: string | null;
  integration: string | null;
  server_url: string | null;
};

type InstanceStatus = "connected" | "connecting" | "disconnected" | "error";
type ServerInstance = {
  instance_name: string;
  status: string;
  owner?: string | null;
  profile_name?: string | null;
  profile_picture_url?: string | null;
  integration?: string | null;
  server_url?: string | null;
};
type EvolutionProxyResponse = {
  ok?: boolean;
  error?: string;
  qr?: string | null;
  state?: string;
  raw?: unknown;
  items?: ServerInstance[];
};

function asInstanceStatus(status: string): InstanceStatus {
  return ["connected", "connecting", "disconnected", "error"].includes(status) ? status as InstanceStatus : "disconnected";
}

function statusVariant(s: string): "default" | "secondary" | "destructive" | "outline" {
  if (s === "connected") return "default";
  if (s === "connecting") return "secondary";
  return "outline";
}

export default function Instances() {
  const { organizationId } = useActiveOrg();
  const [items, setItems] = useState<Instance[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [qrOpen, setQrOpen] = useState(false);
  const [qrInstance, setQrInstance] = useState<Instance | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [qrState, setQrState] = useState<string>("disconnected");
  const pollRef = useRef<number | null>(null);

  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; state?: string; detail?: string; at: string }>>({});

  // Import / sync existing instances from an Evolution server
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [serverItems, setServerItems] = useState<ServerInstance[]>([]);
  const [syncBaseUrl, setSyncBaseUrl] = useState("");
  const [syncApiKey, setSyncApiKey] = useState("");
  const [syncPollSec, setSyncPollSec] = useState(30);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    if (!organizationId) return;
    setLoading(true);
    const { data, error } = await supabase.from("evolution_instances")
      .select("id, name, instance_name, base_url, status, poll_interval_sec, last_polled_at, qr_code, last_seen_at, profile_name, owner_jid, profile_picture_url, integration, server_url")
      .eq("organization_id", organizationId).order("created_at", { ascending: false });
    if (error) {
      toast.error(`Falha ao carregar instâncias: ${error.message}`);
      setLoading(false);
      return;
    }
    setItems((data as Instance[]) ?? []);
    setLoading(false);
  }, [organizationId]);

  useEffect(() => { load(); }, [load]);

  // Realtime status updates
  useEffect(() => {
    if (!organizationId) return;
    const ch = supabase.channel(`inst:${organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "evolution_instances", filter: `organization_id=eq.${organizationId}` },
        (p) => {
          if (p.eventType === "INSERT") {
            const inserted = p.new as Instance;
            setItems((prev) => prev.some((it) => it.id === inserted.id) ? prev : [inserted, ...prev]);
            return;
          }
          if (p.eventType === "DELETE") {
            const removed = p.old as { id: string };
            setItems((prev) => prev.filter((it) => it.id !== removed.id));
            return;
          }
          const updated = p.new as Partial<Instance> & { id: string };
          setItems((prev) => prev.map((it) => it.id === updated.id ? { ...it, ...updated } : it));
        })
      .subscribe();
    const intervalId = window.setInterval(load, 30000);
    return () => { window.clearInterval(intervalId); supabase.removeChannel(ch); };
  }, [organizationId, load]);

  const onCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parsed = schema.safeParse({
      name: fd.get("name"), instance_name: fd.get("instance_name"),
      base_url: fd.get("base_url"), api_key: fd.get("api_key"),
      poll_interval_sec: fd.get("poll_interval_sec"),
    });
    if (!parsed.success) return toast.error(parsed.error.errors[0].message);
    setSubmitting(true);
    const d = parsed.data;
    const { error } = await supabase.from("evolution_instances").insert([{
      organization_id: organizationId!,
      name: d.name,
      instance_name: d.instance_name,
      base_url: d.base_url,
      api_key: d.api_key,
      poll_interval_sec: d.poll_interval_sec,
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

  const callProxy = async (instance_id: string, action: "connect" | "state" | "logout" | "restart") => {
    const data = await invokeEdgeFunction<EvolutionProxyResponse>("evolution-proxy", {
      body: { instance_id, action },
    });
    if (data.error) throw new Error(data.error);
    return data;
  };

  const stopPoll = useCallback(() => {
    if (pollRef.current) { window.clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  const openQr = async (inst: Instance) => {
    setQrInstance(inst);
    setQrOpen(true);
    setQrCode(null);
    setQrState(inst.status);
    setQrLoading(true);
    try {
      const r = await callProxy(inst.id, "connect");
      setQrCode(r.qr ?? null);
    } catch (e) { toast.error((e as Error).message); }
    setQrLoading(false);

    stopPoll();
    pollRef.current = window.setInterval(async () => {
      try {
        const s = await callProxy(inst.id, "state");
        setQrState(s.state ?? "unknown");
        if (s.state === "connected") {
          stopPoll();
          toast.success("WhatsApp conectado!");
          setTimeout(() => setQrOpen(false), 1200);
          load();
        } else if (!qrCode) {
          // refresh QR if it expired
          const r = await callProxy(inst.id, "connect");
          if (r.qr) setQrCode(r.qr);
        }
      } catch { /* keep polling */ }
    }, 3000);
  };

  useEffect(() => () => stopPoll(), [stopPoll]);

  const refreshState = async (inst: Instance) => {
    try {
      const s = await callProxy(inst.id, "state");
      toast.success(`Estado: ${s.state}`);
      load();
    } catch (e) { toast.error((e as Error).message); }
  };

  const logout = async (inst: Instance) => {
    if (!confirm("Desconectar esta sessão WhatsApp?")) return;
    try {
      await callProxy(inst.id, "logout");
      toast.success("Sessão encerrada");
      load();
    } catch (e) { toast.error((e as Error).message); }
  };

  const testConnection = async (inst: Instance) => {
    setTesting((p) => ({ ...p, [inst.id]: true }));
    try {
      const s = await callProxy(inst.id, "state");
      setTestResult((p) => ({
        ...p,
        [inst.id]: { ok: true, state: s.state, detail: JSON.stringify(s.raw ?? {}, null, 2), at: new Date().toLocaleTimeString("pt-BR") },
      }));
      toast.success(`Conexão OK · estado: ${s.state}`);
      load();
    } catch (e) {
      setTestResult((p) => ({
        ...p,
        [inst.id]: { ok: false, detail: (e as Error).message, at: new Date().toLocaleTimeString("pt-BR") },
      }));
      toast.error(`Falha: ${(e as Error).message}`);
    } finally {
      setTesting((p) => ({ ...p, [inst.id]: false }));
    }
  };

  const openSync = async () => {
    setSyncOpen(true);
    setServerItems([]);
    setSelected({});
    // Pre-fill with credentials of an existing instance (api_key not exposed; user re-enters)
    const existing = items[0];
    if (existing) setSyncBaseUrl(existing.base_url);
    // Try auto-fetch using an existing instance via authenticated proxy
    if (existing) {
      setSyncLoading(true);
      try {
        const data = await invokeEdgeFunction<EvolutionProxyResponse>("evolution-proxy", {
          body: { instance_id: existing.id, action: "fetchInstances" },
        });
        if (data.error) throw new Error(data.error);
        setServerItems(data.items ?? []);
        await load();
      } catch (e) {
        toast.message("Informe Base URL e API Key para listar instâncias do servidor.");
      } finally {
        setSyncLoading(false);
      }
    }
  };

  const fetchServerInstances = async () => {
    if (!organizationId) return;
    if (!syncBaseUrl || !syncApiKey) return toast.error("Informe Base URL e API Key");
    setSyncLoading(true);
    try {
      const data = await invokeEdgeFunction<EvolutionProxyResponse>("evolution-proxy", {
        body: {
          action: "fetchInstancesAdHoc",
          organization_id: organizationId,
          base_url: syncBaseUrl,
          api_key: syncApiKey,
        },
      });
      if (data.error) throw new Error(data.error);
      setServerItems(data.items ?? []);
      await load();
      const existing = new Set(items.map((i) => i.instance_name));
      const preSel: Record<string, boolean> = {};
      (data.items ?? []).forEach((it) => { if (!existing.has(it.instance_name)) preSel[it.instance_name] = true; });
      setSelected(preSel);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSyncLoading(false);
    }
  };

  const importSelected = async () => {
    if (!organizationId) return;
    const existingByName = new Map(items.map((i) => [i.instance_name, i]));
    const toImport = serverItems.filter((s) => selected[s.instance_name] && !existingByName.has(s.instance_name));
    if (toImport.length === 0) return toast.message("Nada para importar");
    // Need credentials. Reuse existing instance creds when present, otherwise require dialog inputs.
    const reuse = items[0];
    const baseUrl = syncBaseUrl || reuse?.base_url;
    if (!baseUrl) return toast.error("Base URL ausente");
    if (!syncApiKey && !reuse) return toast.error("API Key ausente");

    setImporting(true);
    try {
      // If reusing existing creds, we can't read api_key from client; require user to type it.
      if (!syncApiKey) {
        toast.error("Cole a API Key da Evolution para importar.");
        setImporting(false);
        return;
      }
      const rows = toImport.map((s) => ({
        organization_id: organizationId,
        name: s.profile_name || s.instance_name,
        instance_name: s.instance_name,
        base_url: baseUrl,
        api_key: syncApiKey,
        status: asInstanceStatus(s.status),
        poll_interval_sec: syncPollSec,
        owner_jid: s.owner ?? null,
        profile_name: s.profile_name ?? null,
        profile_picture_url: s.profile_picture_url ?? null,
        integration: s.integration ?? null,
        server_url: s.server_url ?? null,
      }));
      const { error } = await supabase.from("evolution_instances").insert(rows);
      if (error) throw new Error(error.message);
      toast.success(`${rows.length} instância(s) importada(s)`);
      setSyncOpen(false);
      load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Instâncias Evolution</h1>
          <p className="text-muted-foreground mt-1">Conecte seu WhatsApp via QR Code. As mensagens são sincronizadas automaticamente a cada poucos segundos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openSync}>
            <DownloadCloud className="mr-2 h-4 w-4" /> Sincronizar do servidor
          </Button>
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
                <div><Label>Intervalo de polling (segundos)</Label><Input name="poll_interval_sec" type="number" min={10} max={300} defaultValue={30} required /></div>
                <DialogFooter>
                  <Button type="submit" disabled={submitting}>{submitting ? "Salvando..." : "Criar"}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {loading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : items.length === 0 ? (
        <Card><CardContent className="py-12 text-center">
          <Smartphone className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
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
                  {it.profile_name && it.profile_name !== it.name && (
                    <p className="text-xs text-muted-foreground mt-1">Perfil Evolution: {it.profile_name}</p>
                  )}
                </div>
                <Badge variant={statusVariant(it.status)}>{it.status}</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="text-xs text-muted-foreground">
                  Polling a cada {it.poll_interval_sec}s
                  {it.last_polled_at && <> · último polling: {new Date(it.last_polled_at).toLocaleTimeString("pt-BR")}</>}
                  {it.last_seen_at && <> · visto na Evolution: {new Date(it.last_seen_at).toLocaleTimeString("pt-BR")}</>}
                </div>
                {(it.owner_jid || it.integration || it.server_url) && (
                  <div className="grid gap-1 rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
                    {it.owner_jid && <div><span className="font-medium text-foreground">Dono:</span> {it.owner_jid}</div>}
                    {it.integration && <div><span className="font-medium text-foreground">Integração:</span> {it.integration}</div>}
                    {it.server_url && <div><span className="font-medium text-foreground">Servidor:</span> {it.server_url}</div>}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => testConnection(it)} disabled={testing[it.id]}>
                    {testing[it.id] ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plug className="h-4 w-4 mr-1" />}
                    Testar conexão
                  </Button>
                  <Button size="sm" onClick={() => openQr(it)}>
                    <QrCode className="h-4 w-4 mr-1" /> Conectar (QR)
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => refreshState(it)}>
                    <RefreshCw className="h-4 w-4 mr-1" /> Atualizar status
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => logout(it)}>
                    <LogOut className="h-4 w-4 mr-1" /> Desconectar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => remove(it.id)}>
                    <Trash2 className="h-4 w-4 mr-1" /> Remover
                  </Button>
                </div>
                {testResult[it.id] && (
                  <div className={`rounded-md border p-3 text-xs ${testResult[it.id].ok ? "border-success/40 bg-success/5" : "border-destructive/40 bg-destructive/5"}`}>
                    <div className="flex items-center gap-2 font-medium">
                      {testResult[it.id].ok
                        ? <><CheckCircle2 className="h-4 w-4 text-success" /> Conexão OK · estado: {testResult[it.id].state}</>
                        : <><XCircle className="h-4 w-4 text-destructive" /> Falha ao conectar</>}
                      <span className="ml-auto text-muted-foreground font-normal">{testResult[it.id].at}</span>
                    </div>
                    {testResult[it.id].detail && (
                      <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all text-[11px] text-muted-foreground">
{testResult[it.id].detail}
                      </pre>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={qrOpen} onOpenChange={(o) => { setQrOpen(o); if (!o) stopPoll(); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Conectar WhatsApp — {qrInstance?.name}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-3 py-2">
            {qrLoading ? (
              <div className="h-64 w-64 grid place-items-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
            ) : qrState === "connected" ? (
              <div className="h-64 w-64 grid place-items-center text-center">
                <div>
                  <div className="text-3xl mb-2">✅</div>
                  <p className="font-medium">Conectado!</p>
                </div>
              </div>
            ) : qrCode ? (
              <img
                src={qrCode.startsWith("data:") ? qrCode : `data:image/png;base64,${qrCode}`}
                alt="QR Code WhatsApp"
                className="h-64 w-64 rounded border"
              />
            ) : (
              <div className="h-64 w-64 grid place-items-center text-sm text-muted-foreground text-center px-4">
                QR não recebido. Verifique a URL e a API Key da Evolution.
              </div>
            )}
            <div className="text-xs text-muted-foreground text-center">
              Abra o WhatsApp → Aparelhos conectados → Conectar aparelho.<br />
              Estado atual: <span className="font-medium">{qrState}</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Sincronizar instâncias do servidor Evolution</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Lista as instâncias que já existem no seu servidor Evolution e importa as que ainda não estão registradas aqui — sem precisar criar uma nova.
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label>Base URL</Label>
                <Input value={syncBaseUrl} onChange={(e) => setSyncBaseUrl(e.target.value)} placeholder="https://evolution.seudominio.com" />
              </div>
              <div>
                <Label>API Key</Label>
                <Input type="password" value={syncApiKey} onChange={(e) => setSyncApiKey(e.target.value)} placeholder="Cole a apikey global ou da instância" />
              </div>
              <div>
                <Label>Intervalo de polling (segundos)</Label>
                <Input type="number" min={10} max={300} value={syncPollSec} onChange={(e) => setSyncPollSec(Number(e.target.value) || 30)} />
              </div>
              <div className="flex items-end">
                <Button variant="secondary" onClick={fetchServerInstances} disabled={syncLoading} className="w-full">
                  {syncLoading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}
                  Listar instâncias
                </Button>
              </div>
            </div>

            <div className="border rounded-md max-h-72 overflow-auto">
              {serverItems.length === 0 ? (
                <p className="text-sm text-muted-foreground p-4 text-center">
                  {syncLoading ? "Carregando..." : "Nenhuma instância listada. Informe as credenciais e clique em Listar."}
                </p>
              ) : (
                <ul className="divide-y">
                  {serverItems.map((s) => {
                    const exists = items.some((i) => i.instance_name === s.instance_name);
                    return (
                      <li key={s.instance_name} className="flex items-center gap-3 p-3">
                        <input
                          type="checkbox"
                          disabled={exists}
                          checked={!!selected[s.instance_name]}
                          onChange={(e) => setSelected((p) => ({ ...p, [s.instance_name]: e.target.checked }))}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{s.instance_name}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {s.profile_name || s.owner || "—"} · estado: {s.status}{s.integration ? ` · ${s.integration}` : ""}
                          </p>
                        </div>
                        {exists
                          ? <Badge variant="secondary">já importada</Badge>
                          : <Badge variant="outline">nova</Badge>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSyncOpen(false)}>Cancelar</Button>
            <Button onClick={importSelected} disabled={importing || serverItems.length === 0}>
              {importing ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <DownloadCloud className="h-4 w-4 mr-1" />}
              Importar selecionadas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
