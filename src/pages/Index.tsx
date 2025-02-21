
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import Navbar from "@/components/Navbar";
import ContactSection from "@/components/ContactSection";
import ChatBot from "@/components/ChatBot";

const features = [
  {
    title: "Central Telefônica em Nuvem",
    description: "Sistema completo de telefonia hospedado na nuvem, permitindo acesso seguro de qualquer lugar e reduzindo custos com infraestrutura.",
    link: "/central-telefonica"
  },
  {
    title: "Gravação de Chamadas",
    description: "Armazenamento seguro e organizado de todas as chamadas, com fácil acesso para consultas e controle de qualidade.",
    link: "/gravacao-chamadas"
  },
  {
    title: "URA Personalizável",
    description: "Crie menus interativos personalizados para atendimento automático, otimizando o direcionamento de chamadas.",
    link: "/ura"
  },
  {
    title: "Integrações CRM",
    description: "Conecte seu sistema telefônico com as principais plataformas de CRM do mercado para uma gestão unificada.",
    link: "/integracoes"
  },
  {
    title: "Relatórios Detalhados",
    description: "Análises completas do seu sistema telefônico, incluindo métricas de atendimento, volume de chamadas e desempenho.",
    link: "/relatorios"
  },
  {
    title: "Suporte 24/7",
    description: "Equipe técnica especializada disponível 24 horas por dia, 7 dias por semana para garantir o funcionamento contínuo do seu sistema.",
    link: "/suporte"
  }
];

const Index = () => {
  return (
    <div className="min-h-screen">
      <Navbar />
      
      {/* Hero Section */}
      <section id="inicio" className="pt-32 pb-20 bg-gradient-to-b from-secondary to-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center animate-fade-up">
            <h1 className="text-5xl font-bold mb-6">
              Soluções Modernas em Telefonia IP
            </h1>
            <p className="text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
              Transforme sua comunicação empresarial com nossa plataforma avançada de telefonia em nuvem
            </p>
            <div className="flex justify-center gap-4">
              <Button size="lg">
                Comece Agora
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
              <Button variant="outline" size="lg">
                Saiba Mais
                <ArrowRight className="ml-2 h-5 w-5" />
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="servicos" className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16 animate-fade-up">
            <h2 className="text-3xl font-bold mb-4">Recursos Principais</h2>
            <p className="text-muted-foreground">
              Tudo que você precisa para uma comunicação eficiente
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature, index) => (
              <div
                key={index}
                className="p-6 bg-white rounded-lg shadow-sm border animate-fade-up hover:shadow-md transition-shadow"
                style={{ animationDelay: `${index * 100}ms` }}
              >
                <div className="flex items-start space-x-3 mb-4">
                  <div className="bg-primary/10 p-2 rounded-full mt-1">
                    <Check className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold">{feature.title}</h3>
                    <p className="text-muted-foreground mt-2 text-sm">
                      {feature.description}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex justify-end">
                  <Button variant="ghost" size="sm" className="text-primary" asChild>
                    <a href={feature.link}>
                      Saiba Mais
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </a>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contact Section */}
      <ContactSection />
      
      {/* Footer */}
      <footer className="bg-white border-t py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-muted-foreground">
              © 2024 ConnectPBX. Todos os direitos reservados.
            </p>
          </div>
        </div>
      </footer>

      {/* Chatbot */}
      <ChatBot />
    </div>
  );
};

export default Index;
