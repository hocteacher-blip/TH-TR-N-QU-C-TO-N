import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bot, X, Send, Sparkles, Loader2, MessageSquare, BookOpen, Clock, HelpCircle, Trophy } from 'lucide-react';
import { useAuth } from '../App';
import { cn } from '../lib/utils';

interface Message {
  role: 'user' | 'model';
  text: string;
  timestamp: Date;
}

export function LibraryChatbot() {
  const { profile } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'model',
      text: `Xin chào ${profile?.name || 'bạn đọc'}! 👋 Tôi là **Thủ thư AI** của Thư viện số. Tôi có thể giúp bạn tìm hiểu quy định mượn trả, hướng bối cảnh tích lũy điểm thưởng, hoặc gợi ý những tựa sách thú vị nhất. Bạn cần tôi trợ giúp gì hôm nay?`,
      timestamp: new Date()
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showPulse, setShowPulse] = useState(true);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isLoading]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 200);
      setShowPulse(false);
    }
  }, [isOpen]);

  const handleSend = async (textToSend: string) => {
    if (!textToSend.trim() || isLoading) return;

    const userMessage = textToSend.trim();
    setInput('');
    
    // Add user message to state
    setMessages(prev => [...prev, {
      role: 'user',
      text: userMessage,
      timestamp: new Date()
    }]);

    setIsLoading(true);

    try {
      // Package context from user profile
      const userContext = profile ? {
        ten_sinh_vien: profile.name || null,
        vai_tro: profile.role || 'student',
        diem_tich_luy: profile.readingPoints || 0,
        danh_sach_huy_hieu: profile.badges || [],
        tai_khoan_vip: !!profile.isVIP,
        so_lan_muon_sach: profile.lifetimeBorrowings || 0
      } : null;

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userMessage,
          history: messages.map(msg => ({
            role: msg.role === 'model' ? 'model' : 'user',
            text: msg.text
          })),
          context: userContext
        })
      });

      if (!response.ok) {
        throw new Error('Hệ thống bận, vui lòng thử lại sau.');
      }

      const data = await response.json();
      
      setMessages(prev => [...prev, {
        role: 'model',
        text: data.text || 'Thư viện không thể nhận diện được câu trả lời lúc này.',
        timestamp: new Date()
      }]);
    } catch (error: any) {
      console.error('Chatbot API error:', error);
      setMessages(prev => [...prev, {
        role: 'model',
        text: '❌ **Đã xảy ra lỗi:** Thư viện AI tạm thời gặp sự cố kết nối. Quý bạn đọc hãy tải lại trang hoặc thử lại sau ít phút.',
        timestamp: new Date()
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSend(input);
  };

  const suggestions = [
    { label: 'Giờ mở cửa thư viện?', icon: Clock },
    { label: 'Quy định mượn trả?', icon: BookOpen },
    { label: 'Cách nâng cấp tài khoản VIP?', icon: Trophy },
    { label: 'Cách tích điểm Reading Points?', icon: Sparkles }
  ];

  // Render markdown text parts simply (bold, inline-code etc.)
  const renderMessageText = (text: string) => {
    // Basic Markdown parser for beautiful output
    const parts = text.split(/(\*\*.*?\*\*|\*.*?\*|`.*?`|\n)/);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index} className="font-extrabold text-slate-900">{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*')) {
        return <em key={index} className="italic text-slate-800">{part.slice(1, -1)}</em>;
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={index} className="px-1.5 py-0.5 bg-slate-100 rounded text-rose-600 font-mono text-[11px] font-bold">{part.slice(1, -1)}</code>;
      }
      if (part === '\n') {
        return <br key={index} />;
      }
      return part;
    });
  };

  return (
    <div className="fixed bottom-6 right-6 z-[200] font-sans">
      {/* Chat button trigger */}
      <div className="relative">
        <button
          id="lib-chatbot-trigger"
          onClick={() => setIsOpen(!isOpen)}
          className={cn(
            "p-4 bg-gradient-to-tr from-blue-600 to-indigo-600 text-white rounded-full shadow-2xl transition-all duration-300 hover:scale-110 active:scale-95 group focus:outline-none flex items-center justify-center border border-white/20",
            isOpen ? "rotate-90 bg-slate-900" : ""
          )}
        >
          {isOpen ? (
            <X className="w-6 h-6" />
          ) : (
            <Bot className="w-6 h-6 group-hover:animate-pulse" />
          )}
        </button>

        {/* Pulse effect indicator for notifications */}
        <AnimatePresence>
          {showPulse && !isOpen && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-rose-500 border-2 border-white flex items-center justify-center">
                <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
              </span>
            </span>
          )}
        </AnimatePresence>
      </div>

      {/* Chat window panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85, y: 30 }}
            transition={{ type: 'spring', stiffness: 260, damping: 25 }}
            className="absolute bottom-20 right-0 w-[420px] max-w-[calc(100vw-32px)] h-[580px] bg-white rounded-[32px] border border-slate-100 shadow-[0_20px_50px_rgba(30,41,59,0.15)] flex flex-col overflow-hidden"
          >
            {/* Header section */}
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-5 flex items-center justify-between border-b border-white/10 relative">
              <div className="absolute top-0 right-0 w-24 h-24 bg-white/5 rounded-full blur-2xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
              
              <div className="flex items-center gap-3.5 relative z-10">
                <div className="w-11 h-11 bg-white/15 rounded-2xl flex items-center justify-center shadow-inner border border-white/10 shrink-0">
                  <Bot className="w-6 h-6 text-yellow-300" />
                </div>
                <div>
                  <h4 className="font-extrabold text-[15px] tracking-tight leading-tight flex items-center gap-1.5">
                    Thủ thư AI Thư viện
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-500/20 text-emerald-300 rounded text-[9px] font-bold border border-emerald-500/30">
                      <span className="w-1 h-1 bg-emerald-300 rounded-full animate-ping" />
                      Trực tuyến
                    </span>
                  </h4>
                  <p className="text-[11px] text-blue-100 font-medium">Hỗ trợ giải đáp học tập & mượn sách 24/7</p>
                </div>
              </div>

              <button
                onClick={() => setIsOpen(false)}
                className="p-1 px-2.5 rounded-xl bg-white/10 hover:bg-white/25 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-300 text-blue-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Messages box */}
            <div className="flex-1 overflow-y-auto p-5 bg-slate-50/50 space-y-4">
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={cn(
                    "flex flex-col max-w-[85%]",
                    msg.role === 'user' ? "ml-auto items-end" : "mr-auto items-start"
                  )}
                >
                  <div
                    className={cn(
                      "px-4 py-3 text-sm leading-relaxed",
                      msg.role === 'user'
                        ? "bg-blue-600 text-white rounded-t-[20px] rounded-bl-[20px] shadow-md shadow-blue-100"
                        : "bg-white text-slate-800 rounded-t-[20px] rounded-br-[20px] border border-slate-100 shadow-sm"
                    )}
                  >
                    {renderMessageText(msg.text)}
                  </div>
                  <span className="text-[9px] text-slate-400 font-medium mt-1 px-1.5">
                    {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center gap-2 px-4 py-3 bg-white border border-slate-100 shadow-sm rounded-t-[20px] rounded-br-[20px] max-w-[60px] mr-auto">
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-600"></span>
                  </span>
                  <span className="flex h-2 w-2 relative animate-bounce [animation-delay:0.2s]">
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
                  </span>
                  <span className="flex h-2 w-2 relative animate-bounce [animation-delay:0.4s]">
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-400"></span>
                  </span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick Suggestions Shelf */}
            <div className="px-5 py-3 bg-white border-t border-slate-50 overflow-x-auto whitespace-nowrap flex gap-2 scrollbar-none shrink-0">
              {suggestions.map((sug, i) => {
                const Icon = sug.icon;
                return (
                  <button
                    key={i}
                    onClick={() => handleSend(sug.label)}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 border border-slate-100 hover:border-blue-200 text-slate-600 hover:bg-blue-50 hover:text-blue-700 transition-all rounded-full text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {sug.label}
                  </button>
                );
              })}
            </div>

            {/* Input submission box */}
            <form onSubmit={handleSubmit} className="p-4 bg-white border-t border-slate-100 flex gap-2 shrink-0">
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Đặt câu hỏi cho thủ thư AI..."
                disabled={isLoading}
                className="flex-1 px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-200 transition-all disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!input.trim() || isLoading}
                className="p-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl shadow-lg shadow-blue-100 hover:shadow-indigo-100 transition-all focus:outline-none focus:ring-2 focus:ring-blue-300 shrink-0 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
