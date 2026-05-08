import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

type Membership = {
  organization_id: string;
  role: "super_admin" | "owner" | "admin" | "agent" | "viewer";
  organization: { id: string; name: string; slug: string; plan: string };
};

interface AuthCtx {
  session: Session | null;
  user: User | null;
  loading: boolean;
  isSuperAdmin: boolean;
  memberships: Membership[];
  activeOrgId: string | null;
  setActiveOrgId: (id: string) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | undefined>(undefined);

const fallbackAuthContext: AuthCtx = {
  session: null,
  user: null,
  loading: false,
  isSuperAdmin: false,
  memberships: [],
  activeOrgId: null,
  setActiveOrgId: () => undefined,
  refresh: async () => undefined,
  signOut: async () => undefined,
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<string | null>(
    localStorage.getItem("ch.activeOrg")
  );

  const setActiveOrgId = (id: string) => {
    localStorage.setItem("ch.activeOrg", id);
    setActiveOrgIdState(id);
  };

  const loadProfileData = async (uid: string) => {
    const { error: bootstrapError } = await supabase.rpc("ensure_super_admin_bootstrap" as never, { _user_id: uid } as never);

    if (bootstrapError && bootstrapError.code !== "PGRST202") {
      throw bootstrapError;
    }

    const [{ data: admin }, { data: mems }] = await Promise.all([
      supabase.from("platform_admins").select("user_id").eq("user_id", uid).maybeSingle(),
      supabase
        .from("organization_members")
        .select("organization_id, role, organization:organizations(id,name,slug,plan)")
        .eq("user_id", uid),
    ]);
    setIsSuperAdmin(!!admin);
    const m = (mems ?? []) as unknown as Membership[];
    setMemberships(m);
    const stored = localStorage.getItem("ch.activeOrg");
    const validStored = stored && m.some((x) => x.organization_id === stored);
    if (!validStored && m.length > 0) {
      setActiveOrgId(m[0].organization_id);
    }
  };

  const refresh = async () => {
    if (user) await loadProfileData(user.id);
  };

  const clearInvalidRefreshToken = async () => {
    await supabase.auth.signOut({ scope: "local" });
    localStorage.removeItem("ch.activeOrg");
    setActiveOrgIdState(null);
    setSession(null);
    setUser(null);
    setIsSuperAdmin(false);
    setMemberships([]);
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_evt, sess) => {
      setSession(sess);
      setUser(sess?.user ?? null);
      if (sess?.user) {
        setTimeout(() => loadProfileData(sess.user.id), 0);
      } else {
        setIsSuperAdmin(false);
        setMemberships([]);
      }
    });

    supabase.auth.getSession().then(async ({ data: { session }, error }) => {
      if (error?.message?.includes("Invalid Refresh Token")) {
        await clearInvalidRefreshToken();
        setLoading(false);
        return;
      }

      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) loadProfileData(session.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });

    return () => subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    localStorage.removeItem("ch.activeOrg");
    setActiveOrgIdState(null);
  };

  return (
    <Ctx.Provider value={{ session, user, loading, isSuperAdmin, memberships, activeOrgId, setActiveOrgId, refresh, signOut }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  const c = useContext(Ctx);
  return c ?? fallbackAuthContext;
}
