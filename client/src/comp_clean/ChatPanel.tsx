import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquare,
  Send,
  Copy,
  Check,
  ChevronDown,
  Shield,
} from 'lucide-react';
import { ChatMessage } from '../types.js';
import { Card } from './ui/Card.js';
import { Button } from './ui/Button.js';
import { useToast } from './ui/Toast.js';

interface ChatPanelProps {
  messages: ChatMessage[];
  currentRole: 'sender' | 'receiver';
  onSendMessage: (text: string) => Promise<void>;
  disabled?: boolean;
}

const QUICK_SNIPPETS = [
  '4K Export ready for review',
  'Client brief & assets attached',
  'Confidential NDA files',
  'Beam link active for this session',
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
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    if (isOpen && chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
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
    showToast('Message copied to clipboard', 'info');
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <Card variant="normal" enableSpotlight={false} className="w-full">
      {/* Header / Toggle Accordion */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="px-5 py-3.5 flex items-center justify-between cursor-pointer select-none border-b border-border-subtle bg-surface-raised/40 hover:bg-surface-raised/70 transition-colors"
      >
        <div className="flex items-center space-x-2.5">
          <div className="w-7 h-7 rounded-md bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
            <MessageSquare className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-text-1">Text & Notes Beam</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                <Shield className="w-2.5 h-2.5" /> E2EE
              </span>
            </div>
            <p className="text-[11px] text-text-3">Instant plain text notes & instructions — zero login</p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {messages.length > 0 && (
            <span className="text-[10px] font-mono font-bold bg-surface-raised text-text-2 px-2 py-0.5 rounded-full border border-border-subtle">
              {messages.length}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-text-3 transition-transform duration-state ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </div>
      </div>

      {/* Accordion Body */}
      {isOpen && (
        <div className="p-4 space-y-3 animate-enter">
          {/* Quick Snippets */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_SNIPPETS.map((snippet, idx) => (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => handleSend(snippet)}
                className="px-2.5 py-1 rounded-sm bg-surface-raised hover:bg-surface-overlay border border-border-subtle hover:border-border-strong text-[11px] text-text-3 hover:text-text-1 transition-all disabled:opacity-40 cursor-pointer"
              >
                + {snippet}
              </button>
            ))}
          </div>

          {/* Messages Container */}
          <div ref={chatContainerRef} className="h-44 overflow-y-auto space-y-2 p-3 rounded-md bg-bg-1 border border-border-subtle custom-scrollbar">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-text-muted space-y-1">
                <p className="text-xs">No notes exchanged yet in this room.</p>
                <p className="text-[10px]">Send instructions or project remarks to the peer node.</p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMe = msg.sender === currentRole;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center space-x-1 mb-0.5">
                      <span className="text-[10px] text-text-muted font-mono uppercase">
                        {isMe ? 'You' : 'Peer'}
                      </span>
                      <span className="text-[9px] text-text-muted">
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div
                      className={`group relative max-w-[85%] px-3 py-2 rounded-md text-xs leading-relaxed break-words border ${
                        isMe
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-950 dark:text-emerald-100 font-medium rounded-tr-none'
                          : 'bg-surface-raised border-border-strong text-text-1 rounded-tl-none'
                      }`}
                    >
                      <span>{msg.text}</span>
                      <button
                        onClick={() => copyMessage(msg.id, msg.text)}
                        className="opacity-0 group-hover:opacity-100 transition-opacity ml-2 inline-block text-text-3 hover:text-text-1 cursor-pointer align-middle"
                        title="Copy note"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-400 inline" />
                        ) : (
                          <Copy className="w-3 h-3 inline" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={disabled}
              placeholder={disabled ? 'Connect room to send notes...' : 'Type note and press Enter...'}
              className="flex-1 px-3 py-2 rounded-md bg-bg-1 border border-border-strong focus:border-cyan-400 text-xs text-text-1 placeholder-text-muted outline-none transition-all disabled:opacity-40"
            />
            <Button
              variant="cyan"
              size="sm"
              icon={<Send className="w-3.5 h-3.5" />}
              disabled={!inputText.trim() || isSending || disabled}
              onClick={() => handleSend()}
            >
              Send
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
};
