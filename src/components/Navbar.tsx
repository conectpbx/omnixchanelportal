
import { useState, useEffect } from "react";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <nav className={`fixed w-full z-50 transition-all duration-300 ${isScrolled ? "bg-white/80 backdrop-blur-md shadow-sm" : "bg-transparent"}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex-shrink-0">
            <span className="text-2xl font-bold text-primary">ConnectPBX</span>
          </div>
          
          <div className="hidden md:block">
            <div className="ml-10 flex items-center space-x-4">
              <a href="#inicio" className="hover:text-primary transition-colors">Início</a>
              <a href="#servicos" className="hover:text-primary transition-colors">Serviços</a>
              <a href="#sobre" className="hover:text-primary transition-colors">Sobre</a>
              <a href="#contato" className="hover:text-primary transition-colors">Contato</a>
              <Button>Iniciar Agora</Button>
            </div>
          </div>
          
          <div className="md:hidden">
            <button onClick={() => setIsOpen(!isOpen)} className="text-gray-700">
              {isOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {isOpen && (
        <div className="md:hidden bg-white/95 backdrop-blur-md">
          <div className="px-2 pt-2 pb-3 space-y-1 sm:px-3">
            <a href="#inicio" className="block px-3 py-2 hover:text-primary transition-colors">Início</a>
            <a href="#servicos" className="block px-3 py-2 hover:text-primary transition-colors">Serviços</a>
            <a href="#sobre" className="block px-3 py-2 hover:text-primary transition-colors">Sobre</a>
            <a href="#contato" className="block px-3 py-2 hover:text-primary transition-colors">Contato</a>
            <Button className="w-full mt-2">Iniciar Agora</Button>
          </div>
        </div>
      )}
    </nav>
  );
}
