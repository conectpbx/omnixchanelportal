import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2, ShieldOff } from "lucide-react";

export function ProtectedRoute({ children, requireSuperAdmin = false }: { children: React.ReactNode; requireSuperAdmin?: boolean }) {
  const { user, loading, isSuperAdmin } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace state={{ from: location }} />;
  if (requireSuperAdmin && !isSuperAdmin) {
    return (
      <div className="min-h-screen grid place-items-center bg-gradient-soft p-6">
        <div className="max-w-md text-center">
          <ShieldOff className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
          <h1 className="text-xl font-semibold">Acesso restrito</h1>
          <p className="text-muted-foreground mt-1 text-sm">Apenas super administradores podem acessar esta área.</p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
