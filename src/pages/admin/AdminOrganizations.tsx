import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, UserPlus, ShieldCheck, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";

const createUserSchema = z.object({
  fullName: z.string().trim().min(2, "Nome deve ter pelo menos 2 caracteres").max(120),
  email: z.string().trim().email("E-mail inválido").max(255),
  password: z.string().min(8, "Senha deve ter no mínimo 8 caracteres").max(128),
});

export default function AdminOrganizations() {
  const { isSuperAdmin, refresh } = useAuth();
  const [orgs, setOrgs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState<string | null>(null);
  const [members, setMembers] = useState<Record<string, any[]>>({});
  const [memberRole, setMemberRole] = useState("agent");
  const [adminEmail, setAdminEmail] = useState("");
  const [promoting, setPromoting] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase.from("organizations").select("*").order("created_at", { ascending: false });
    setOrgs(data ?? []);
    setLoading(false);
  };
  useEffect(() => { if (isSuperAdmin) load(); }, [isSuperAdmin]);

  const loadMembers = async (orgId: string) => {
    const { data: memberRows, error } = await supabase
      .from("organization_members")
      .select("id, role, user_id")
      .eq("organization_id", orgId);
    if (error) return toast.error(error.message);

    const userIds = (memberRows ?? []).map((member) => member.user_id);
    const { data: profiles } = userIds.length
      ? await supabase.from("profiles").select("id, email, full_name").in("id", userIds)
      : { data: [] };
    const profilesById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    setMembers((m) => ({
      ...m,
      [orgId]: (memberRows ?? []).map((member) => ({ ...member, profile: profilesById.get(member.user_id) })),
    }));
  };

  const onCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    const slug = String(fd.get("slug") ?? "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");
    if (!name || !slug) return toast.error("Preencha nome e slug");
    const { error } = await supabase.from("organizations").insert({
      name, slug, plan: String(fd.get("plan") ?? "trial") as any,
    });
    if (error) return toast.error(error.message);
    toast.success("Organização criada");
    setOpen(false);
    load();
  };

  const onCreateUser = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parsed = createUserSchema.safeParse({
      fullName: fd.get("fullName"),
      email: fd.get("email"),
      password: fd.get("password"),
    });
    if (!parsed.success) {
      toast.error(parsed.error.errors[0].message);
      return;
    }

    setCreatingUser(true);
    const { data, error } = await supabase.functions.invoke("create-user", {
      body: {
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
        full_name: parsed.data.fullName,
      },
    });
    setCreatingUser(false);

    if (error) return toast.error(error.message);
    if (!data?.ok) return toast.error(data?.error ?? "Falha ao criar conta");

    toast.success(`Conta criada para ${parsed.data.email}`);
    (e.currentTarget as HTMLFormElement).reset();
  };

  const addMember = async (orgId: string, email: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) return;
    const { error } = await supabase.functions.invoke("add-organization-member", {
      body: { organization_id: orgId, email: normalizedEmail, role: memberRole },
    });
    if (error) return toast.error(error.message);
    toast.success("Membro adicionado");
    loadMembers(orgId);
    refresh();
  };

  const removeMember = async (id: string, orgId: string) => {
    if (!confirm("Remover membro?")) return;
    await supabase.from("organization_members").delete().eq("id", id);
    loadMembers(orgId);
  };

  const promoteSuperAdmin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const email = adminEmail.trim().toLowerCase();
    if (!email) return toast.error("Informe o e-mail do usuário");
    setPromoting(true);
    const { error } = await supabase.functions.invoke("promote-super-admin", { body: { email } });
    setPromoting(false);
    if (error) return toast.error(error.message);
    toast.success("Usuário promovido a super admin");
    setAdminEmail("");
  };

  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Organizações</h1>
          <p className="text-muted-foreground mt-1">Crie tenants, contas e gerencie seus membros.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" /> Nova organização</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Nova organização</DialogTitle></DialogHeader>
            <form onSubmit={onCreate} className="space-y-4">
              <div><Label>Nome</Label><Input name="name" required /></div>
              <div><Label>Slug</Label><Input name="slug" required placeholder="acme-corp" /></div>
              <div>
                <Label>Plano</Label>
                <Select name="plan" defaultValue="trial">
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="trial">Trial</SelectItem>
                    <SelectItem value="starter">Starter</SelectItem>
                    <SelectItem value="pro">Pro</SelectItem>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter><Button type="submit">Criar</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <UserRoundPlus className="h-4 w-4 text-primary" /> Criar nova conta
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onCreateUser} className="grid gap-3 md:grid-cols-3">
            <div>
              <Label htmlFor="create-user-name">Nome</Label>
              <Input id="create-user-name" name="fullName" placeholder="Nome do usuário" required />
            </div>
            <div>
              <Label htmlFor="create-user-email">E-mail</Label>
              <Input id="create-user-email" name="email" type="email" placeholder="usuario@empresa.com" required />
            </div>
            <div>
              <Label htmlFor="create-user-password">Senha inicial</Label>
              <Input id="create-user-password" name="password" type="password" required minLength={8} />
            </div>
            <div className="md:col-span-3">
              <Button type="submit" disabled={creatingUser}>{creatingUser ? "Criando..." : "Criar conta"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" /> Super administradores
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={promoteSuperAdmin} className="flex flex-col sm:flex-row gap-2 sm:items-end">
            <div className="flex-1">
              <Label htmlFor="super-admin-email">E-mail do usuário cadastrado</Label>
              <Input id="super-admin-email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} type="email" placeholder="usuario@empresa.com" />
            </div>
            <Button type="submit" disabled={promoting}>{promoting ? "Promovendo..." : "Promover"}</Button>
          </form>
        </CardContent>
      </Card>

      {loading ? <p className="text-sm text-muted-foreground">Carregando...</p>
        : orgs.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma organização ainda.</p>
        : (
        <div className="space-y-3">
          {orgs.map((o) => (
            <Card key={o.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-3">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    {o.name} <Badge variant="outline">{o.plan}</Badge>
                    {!o.is_active && <Badge variant="destructive">inativo</Badge>}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">slug: {o.slug}</p>
                </div>
                <Dialog open={memberOpen === o.id} onOpenChange={(v) => { setMemberOpen(v ? o.id : null); if (v) loadMembers(o.id); }}>
                  <DialogTrigger asChild>
                    <Button size="sm" variant="outline"><UserPlus className="mr-2 h-4 w-4" /> Membros</Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>Membros — {o.name}</DialogTitle></DialogHeader>
                    <AddMemberForm onAdd={(email) => addMember(o.id, email)} role={memberRole} setRole={setMemberRole} />
                    <ul className="divide-y border rounded-md">
                      {(members[o.id] ?? []).length === 0 && <li className="p-3 text-sm text-muted-foreground">Sem membros.</li>}
                      {(members[o.id] ?? []).map((m) => (
                        <li key={m.id} className="p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{m.profile?.full_name ?? "—"}</div>
                            <div className="text-xs text-muted-foreground truncate">{m.profile?.email}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="capitalize">{m.role}</Badge>
                            <Button size="sm" variant="ghost" onClick={() => removeMember(m.id, o.id)}>Remover</Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </DialogContent>
                </Dialog>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                Criada em {new Date(o.created_at).toLocaleDateString("pt-BR")}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AddMemberForm({ onAdd, role, setRole }: { onAdd: (email: string) => void; role: string; setRole: (s: string) => void }) {
  const [email, setEmail] = useState("");
  return (
    <div className="flex gap-2 items-end">
      <div className="flex-1"><Label>E-mail do usuário</Label><Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" /></div>
      <div>
        <Label>Papel</Label>
        <Select value={role} onValueChange={setRole}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="owner">Owner</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="agent">Agent</SelectItem>
            <SelectItem value="viewer">Viewer</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Button onClick={() => { onAdd(email); setEmail(""); }}>Adicionar</Button>
    </div>
  );
}
