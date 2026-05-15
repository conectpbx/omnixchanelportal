import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useActiveOrg } from "@/hooks/useActiveOrg";
import {
  LayoutDashboard, MessageSquare, Settings2, Webhook, Ticket,
  ScrollText, BarChart3, Building2, LogOut, ChevronDown, Shield, Workflow, Server
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";

const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/instances", label: "Instâncias Evolution", icon: Webhook },
  { to: "/app/messages", label: "Mensagens", icon: MessageSquare },
  { to: "/app/rules", label: "Regras de automação", icon: Workflow },
  { to: "/app/zoho", label: "Integração Zoho", icon: Settings2 },
  { to: "/app/n8n", label: "Integração n8n", icon: Workflow },
  { to: "/app/tickets", label: "Tickets", icon: Ticket },
  { to: "/app/reports", label: "Relatórios", icon: BarChart3 },
  { to: "/app/logs", label: "Logs de eventos", icon: ScrollText },
];

const ADMIN_NAV = [
  { to: "/app/admin/organizations", label: "Organizações", icon: Building2 },
  { to: "/app/admin/system-endpoints", label: "Endpoints do sistema", icon: Server },
];

export default function AppLayout() {
  const { user, signOut, memberships, isSuperAdmin } = useAuth();
  const { organization, role, organizationId, setActiveOrgId } = useActiveOrgState();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials = (user?.email ?? "U").slice(0, 2).toUpperCase();

  const sidebar = (
    <aside className="w-64 shrink-0 border-r bg-sidebar text-sidebar-foreground flex flex-col">
      <Link to="/app" className="flex items-center gap-2 px-5 h-16 border-b">
        <div className="w-8 h-8 rounded-lg bg-gradient-hero grid place-items-center text-white font-bold text-sm">CH</div>
        <span className="font-semibold tracking-tight">ChannelHub</span>
      </Link>

      {/* Org switcher */}
      <div className="p-3 border-b">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="w-full flex items-center justify-between gap-2 rounded-md border bg-background px-3 py-2 hover:bg-accent/40 transition">
              <div className="text-left min-w-0">
                <div className="text-xs text-muted-foreground">Organização</div>
                <div className="text-sm font-medium truncate">{organization?.name ?? "Selecione"}</div>
              </div>
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64">
            <DropdownMenuLabel>Suas organizações</DropdownMenuLabel>
            {memberships.length === 0 && (
              <div className="px-2 py-3 text-xs text-muted-foreground">
                Você ainda não pertence a nenhuma organização.
              </div>
            )}
            {memberships.map((m) => (
              <DropdownMenuItem key={m.organization_id} onClick={() => setActiveOrgId(m.organization_id)}>
                <div className="flex items-center justify-between w-full">
                  <span className="truncate">{m.organization.name}</span>
                  {m.organization_id === organizationId && <Badge variant="secondary" className="ml-2">ativa</Badge>}
                </div>
              </DropdownMenuItem>
            ))}
            {isSuperAdmin && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/app/admin/organizations")}>
                  <Shield className="mr-2 h-4 w-4" /> Gerenciar organizações
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2 text-sm transition
               ${isActive ? "bg-primary text-primary-foreground" : "hover:bg-accent/40 text-foreground/80"}`
            }
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </NavLink>
        ))}

        {isSuperAdmin && (
          <>
            <div className="pt-4 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Plataforma
            </div>
            {ADMIN_NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-md px-3 py-2 text-sm transition
                   ${isActive ? "bg-primary text-primary-foreground" : "hover:bg-accent/40 text-foreground/80"}`
                }
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            ))}
          </>
        )}
      </nav>

      <div className="p-3 border-t">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="w-full flex items-center gap-3 rounded-md p-2 hover:bg-accent/40 transition">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs">{initials}</AvatarFallback>
              </Avatar>
              <div className="text-left min-w-0 flex-1">
                <div className="text-sm font-medium truncate">{user?.email}</div>
                <div className="text-xs text-muted-foreground capitalize">{role ?? "—"}</div>
              </div>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            <DropdownMenuItem onClick={signOut}>
              <LogOut className="mr-2 h-4 w-4" /> Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen flex bg-gradient-soft">
      <div className="hidden md:flex">{sidebar}</div>

      {/* Mobile header */}
      <div className="md:hidden fixed top-0 inset-x-0 z-40 h-14 border-b bg-background flex items-center px-4 gap-3">
        <Button size="icon" variant="ghost" onClick={() => setMobileOpen((v) => !v)}>
          ☰
        </Button>
        <Link to="/app" className="font-semibold">ChannelHub</Link>
      </div>
      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/40" onClick={() => setMobileOpen(false)}>
          <div onClick={(e) => e.stopPropagation()}>{sidebar}</div>
        </div>
      )}

      <main className="flex-1 min-w-0 pt-14 md:pt-0">
        <div className="max-w-7xl mx-auto p-4 md:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

// Wraps useActiveOrg + setter
function useActiveOrgState() {
  const { setActiveOrgId } = useAuth();
  return { ...useActiveOrg(), setActiveOrgId };
}
