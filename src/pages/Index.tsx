import { Link } from "react-router-dom";
import { ArrowRight, MessageSquare, Workflow, Ticket, Shield, Zap, BarChart3, Building2, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

const FEATURES = [
  { icon: Webhook, title: "Conector Evolution API", desc: "Receba mensagens de WhatsApp em tempo real via webhook seguro com token único por instância." },
  { icon: Workflow, title: "Regras de automação", desc: "Defina palavras-chave, grupos e condições. Acione tickets automaticamente quando uma regra dispara." },
  { icon: Ticket, title: "Integração Zoho Desk", desc: "Conecte via OAuth e abra tickets no departamento e prioridade certos, com refresh automático de tokens." },
  { icon: Shield, title: "Multi-tenant com RLS", desc: "Isolamento de dados no nível do banco. Cada cliente vê apenas suas mensagens, regras e tickets." },
  { icon: BarChart3, title: "Dashboard e relatórios", desc: "KPIs em tempo real: mensagens recebidas, regras disparadas, tickets criados, taxa de sucesso." },
  { icon: Zap, title: "Fila assíncrona", desc: "Processamento resiliente com retentativas automáticas — nenhum evento se perde." },
];

const STEPS = [
  { n: "01", title: "Cadastre sua organização", desc: "Super admin provisiona o tenant e convida sua equipe com papéis (owner, admin, agent, viewer)." },
  { n: "02", title: "Conecte a Evolution API", desc: "Adicione a URL e a API key da sua instância. Copie o webhook gerado e cole na Evolution." },
  { n: "03", title: "Autorize o Zoho Desk", desc: "Faça OAuth uma vez. Tokens são renovados automaticamente pelo sistema." },
  { n: "04", title: "Crie regras e relaxe", desc: "Mensagens recebidas viram tickets sem intervenção manual. Acompanhe tudo no dashboard." },
];

export default function Index() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-30 backdrop-blur bg-background/80 border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-hero grid place-items-center text-white font-bold text-sm">CH</div>
            <span className="font-semibold tracking-tight">ChannelHub</span>
          </Link>
          <nav className="hidden md:flex items-center gap-8 text-sm">
            <a href="#features" className="text-muted-foreground hover:text-foreground transition">Recursos</a>
            <a href="#how" className="text-muted-foreground hover:text-foreground transition">Como funciona</a>
            <a href="#arch" className="text-muted-foreground hover:text-foreground transition">Arquitetura</a>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <Button asChild><Link to="/app">Abrir portal <ArrowRight className="ml-1 h-4 w-4" /></Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost"><Link to="/auth">Entrar</Link></Button>
                <Button asChild><Link to="/auth">Começar</Link></Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-soft" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 md:py-32">
          <div className="max-w-3xl animate-fade-up">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-soft text-primary text-xs font-medium mb-6">
              <Zap className="h-3 w-3" /> HUB de canais SaaS — Multi-tenant
            </div>
            <h1 className="text-4xl md:text-6xl font-bold tracking-tight leading-[1.05]">
              Conecte <span className="bg-gradient-hero bg-clip-text text-transparent">WhatsApp</span> ao Zoho Desk com regras inteligentes.
            </h1>
            <p className="mt-6 text-lg text-muted-foreground max-w-2xl">
              ChannelHub recebe mensagens da Evolution API, aplica suas regras de negócio e abre tickets automaticamente — com isolamento total por cliente, fila resiliente e auditoria completa.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/auth">Começar gratuitamente <ArrowRight className="ml-2 h-5 w-5" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#how">Como funciona</a>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-24 bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-14">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Tudo que um HUB profissional precisa</h2>
            <p className="mt-3 text-muted-foreground">Construído com as melhores práticas: MVC, RLS multi-tenant, fila persistente e logs auditáveis.</p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f, i) => (
              <div key={i} className="group p-6 bg-card rounded-xl border shadow-card hover:shadow-elevated hover:-translate-y-0.5 transition-all">
                <div className="w-11 h-11 rounded-lg bg-primary-soft text-primary grid place-items-center mb-4 group-hover:bg-primary group-hover:text-primary-foreground transition">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="font-semibold text-lg">{f.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="py-24 bg-secondary/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-14">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Como funciona</h2>
            <p className="mt-3 text-muted-foreground">Quatro passos do cadastro à automação completa.</p>
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            {STEPS.map((s) => (
              <div key={s.n} className="p-6 bg-card rounded-xl border shadow-card">
                <div className="text-4xl font-bold bg-gradient-hero bg-clip-text text-transparent mb-3">{s.n}</div>
                <h3 className="font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Architecture */}
      <section id="arch" className="py-24 bg-background">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Arquitetura</h2>
            <p className="mt-3 text-muted-foreground">Stack moderna, serverless e production-ready.</p>
          </div>
          <div className="grid md:grid-cols-5 gap-3 text-center">
            {[
              { label: "Portal Web", sub: "React + Vite", icon: Building2 },
              { label: "API Backend", sub: "Edge Functions", icon: Webhook },
              { label: "Banco", sub: "PostgreSQL + RLS", icon: Shield },
              { label: "Evolution API", sub: "WhatsApp", icon: MessageSquare },
              { label: "Zoho Desk", sub: "Tickets", icon: Ticket },
            ].map((b, i) => (
              <div key={i} className="p-5 rounded-xl border bg-card shadow-card">
                <b.icon className="h-6 w-6 mx-auto text-primary mb-2" />
                <div className="font-semibold text-sm">{b.label}</div>
                <div className="text-xs text-muted-foreground">{b.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-gradient-hero text-white p-10 md:p-14 shadow-elevated text-center">
            <h2 className="text-3xl md:text-4xl font-bold">Pronto para automatizar seu suporte?</h2>
            <p className="mt-3 text-white/80 max-w-xl mx-auto">Crie sua conta agora e teste a integração ponta a ponta.</p>
            <Button asChild size="lg" variant="secondary" className="mt-8">
              <Link to="/auth">Acessar o portal <ArrowRight className="ml-2 h-5 w-5" /></Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-sm text-muted-foreground text-center">
          © {new Date().getFullYear()} ChannelHub — HUB de canais SaaS multi-tenant.
        </div>
      </footer>
    </div>
  );
}
