import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquare,
  Send,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Shield,
  Sparkles,
} from 'lucide-react';
import { ChatMessage } from '../types.js';

interface ChatPanelProps {
  messages: ChatMessage[];
  currentRole: 'sender' | 'receiver';
  onSendMessage: (text: string) => Promise<void>;
  disabled?: boolean;
}

const QUICK_SNIPPETS = [
  'Print in Black & White',
  'Double-sided printing',
  'Color print please',
  'Single copy of all pages',
];

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  currentRole,
  onSendMessage,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(true);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? inputText).trim();
    if (!text || isSending || disabled) return;

    try {
      setIsSending(true);
      await onSendMessage(text);
      if (!textToSend) {
        setInputText('');
      }
    } catch (err) {
      console.error('Failed to send text:', err);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const copyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="w-full bg-slate-900/80 backdrop-blur-xl rounded-3xl border border-slate-800 shadow-2xl overflow-hidden transition-all duration-300">
      {/* Header / Toggle Accordion */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between p-4 px-6 cursor-pointer hover:bg-slate-800/40 select-none transition-colors border-b border-slate-800/60"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white flex items-center gap-2">
              <span>Text & Notes Beam</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                <Shield className="w-2.5 h-2.5" />
                E2EE
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Instant plain text & print notes — zero login
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {messages.length > 0 && (
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
              {messages.length}
            </span>
          )}
          <button className="text-slate-400 hover:text-white transition-colors">
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Messages History List */}
          <div className="min-h-[140px] max-h-[220px] overflow-y-auto space-y-3 pr-1 custom-scrollbar">
            {messages.length === 0 ? (
              <div className="h-[120px] flex flex-col items-center justify-center text-slate-500 text-xs space-y-1">
                <Sparkles className="w-5 h-5 text-slate-600 mb-1" />
                <p>No messages yet.</p>
                <p className="text-[11px] text-slate-600">
                  Send URLs, roll numbers, or print instructions below.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.sender === currentRole;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mb-1 px-1 font-mono">
                      <span>{isMe ? 'You' : (msg.sender === 'sender' ? 'Mobile' : 'Desktop')}</span>
                      <span>·</span>
                      <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>

                    <div
                      className={`group relative max-w-[85%] sm:max-w-[75%] rounded-2xl p-3 text-xs leading-relaxed break-words shadow-md transition-all ${
                        isMe
                          ? 'bg-gradient-to-r from-emerald-600 to-green-600 text-white rounded-br-none'
                          : 'bg-slate-800/90 text-slate-100 border border-slate-700/60 rounded-bl-none'
                      }`}
                    >
                      <div className="pr-6 select-text whitespace-pre-wrap">{msg.text}</div>

                      {/* Quick Copy Button */}
                      <button
                        onClick={() => copyMessage(msg.id, msg.text)}
                        className={`absolute top-2 right-2 p-1 rounded-md transition-all ${
                          isMe
                            ? 'hover:bg-emerald-700/60 text-emerald-200'
                            : 'hover:bg-slate-700 text-slate-400 hover:text-white'
                        }`}
                        title="Copy text to clipboard"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-white" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 opacity-70 group-hover:opacity-100" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Snippet Buttons */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {QUICK_SNIPPETS.map((snippet, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSend(snippet)}
                disabled={disabled || isSending}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800/60 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/50 transition-all hover:border-slate-600 cursor-pointer disabled:opacity-40"
              >
                + {snippet}
              </button>
            ))}
          </div>

          {/* Input Bar */}
          <div className="flex items-center gap-2 pt-1">
            <input
              type="text"
              placeholder={disabled ? 'Waiting for beam connection...' : 'Type a note, roll #, link or message...'}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={disabled || isSending}
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500/70 text-xs text-white placeholder-slate-500 outline-none transition-all disabled:opacity-50"
            />

            <button
              onClick={() => handleSend()}
              disabled={!inputText.trim() || disabled || isSending}
              className="p-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-semibold transition-all disabled:opacity-30 disabled:cursor-not-allowed shadow-[0_0_15px_rgba(6,182,212,0.25)] cursor-pointer"
              title="Send text message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
