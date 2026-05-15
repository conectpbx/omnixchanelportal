import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import AppLayout from "@/layouts/AppLayout";
import Auth from "./pages/Auth";
import Dashboard from "./pages/app/Dashboard";
import Instances from "./pages/app/Instances";
import Messages from "./pages/app/Messages";
import Rules from "./pages/app/Rules";
import Zoho from "./pages/app/Zoho";
import N8nIntegration from "./pages/app/N8nIntegration";
import Tickets from "./pages/app/Tickets";
import Reports from "./pages/app/Reports";
import Logs from "./pages/app/Logs";
import AdminOrganizations from "./pages/admin/AdminOrganizations";
import SystemEndpoints from "./pages/admin/SystemEndpoints";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<Auth />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/app" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
              <Route index element={<Dashboard />} />
              <Route path="instances" element={<Instances />} />
              <Route path="messages" element={<Messages />} />
              <Route path="rules" element={<Rules />} />
              <Route path="zoho" element={<Zoho />} />
              <Route path="n8n" element={<N8nIntegration />} />
              <Route path="tickets" element={<Tickets />} />
              <Route path="reports" element={<Reports />} />
              <Route path="logs" element={<Logs />} />
              <Route path="admin/organizations" element={<ProtectedRoute requireSuperAdmin><AdminOrganizations /></ProtectedRoute>} />
              <Route path="admin/system-endpoints" element={<ProtectedRoute requireSuperAdmin><SystemEndpoints /></ProtectedRoute>} />
            </Route>
            {/* CATCH-ALL */}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
