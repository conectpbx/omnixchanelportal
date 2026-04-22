import { useAuth } from "@/contexts/AuthContext";

export type Role = "super_admin" | "owner" | "admin" | "agent" | "viewer";

const RANK: Record<Role, number> = {
  super_admin: 100,
  owner: 50,
  admin: 40,
  agent: 20,
  viewer: 10,
};

export function useActiveOrg() {
  const { memberships, activeOrgId, isSuperAdmin } = useAuth();
  const m = memberships.find((x) => x.organization_id === activeOrgId);
  return {
    organizationId: activeOrgId,
    organization: m?.organization ?? null,
    role: (isSuperAdmin ? "super_admin" : m?.role ?? null) as Role | null,
    isSuperAdmin,
  };
}

export function useHasMinRole(min: Role): boolean {
  const { role } = useActiveOrg();
  if (!role) return false;
  return RANK[role] >= RANK[min];
}
