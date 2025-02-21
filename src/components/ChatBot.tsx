
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MessageCircle, X, Send, MinusCircle } from "lucide-react";

interface Message {
  id: number;
  text: string;
  isBot: boolean;
}

const INITIAL_MESSAGE = "Olá! Como posso ajudar você hoje?";

export default function ChatBot() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState("");

  useEffect(() => {
    if (isOpen && messages.length === 0) {
      setMessages([{ id: 1, text: INITIAL_MESSAGE, isBot: true }]);
    }
  }, [isOpen]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    // Add user message
    const userMessage = { id: Date.now(), text: newMessage, isBot: false };
    setMessages(prev => [...prev, userMessage]);
    setNewMessage("");

    // Simulate bot response
    setTimeout(() => {
      const botResponse = { 
        id: Date.now() + 1, 
        text: "Obrigado por sua mensagem! Um de nossos especialistas entrará em contato em breve.", 
        isBot: true 
      };
      setMessages(prev => [...prev, botResponse]);
    }, 1000);
  };

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {!isOpen && !isMinimized && (
        <Button
          onClick={() => setIsOpen(true)}
          className="rounded-full h-14 w-14 shadow-lg"
        >
          <MessageCircle className="h-6 w-6" />
        </Button>
      )}

      {isMinimized && (
        <div 
          className="bg-primary text-white p-3 rounded-full shadow-lg cursor-pointer"
          onClick={() => {
            setIsMinimized(false);
            setIsOpen(true);
          }}
        >
          <MessageCircle className="h-6 w-6" />
        </div>
      )}

      {isOpen && (
        <div className="bg-white rounded-lg shadow-xl w-80 sm:w-96 border">
          <div className="p-4 border-b bg-primary text-white rounded-t-lg flex justify-between items-center">
            <h3 className="font-semibold">Chat ConnectPBX</h3>
            <div className="flex gap-2">
              <MinusCircle
                className="h-5 w-5 cursor-pointer hover:opacity-80"
                onClick={() => {
                  setIsMinimized(true);
                  setIsOpen(false);
                }}
              />
              <X
                className="h-5 w-5 cursor-pointer hover:opacity-80"
                onClick={() => {
                  setIsOpen(false);
                  setMessages([]);
                }}
              />
            </div>
          </div>

          <div className="h-96 overflow-y-auto p-4 space-y-4">
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.isBot ? "justify-start" : "justify-end"}`}
              >
                <div
                  className={`rounded-lg p-3 max-w-[80%] ${
                    message.isBot
                      ? "bg-secondary text-foreground"
                      : "bg-primary text-white"
                  }`}
                >
                  {message.text}
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleSendMessage} className="p-4 border-t flex gap-2">
            <Input
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Digite sua mensagem..."
              className="flex-1"
            />
            <Button type="submit" size="icon">
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
