import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  Lock,
  Trash2,
  Copy,
  Check,
  RefreshCw,
  Clock,
  User,
  Laptop,
  AlertTriangle,
  MessageSquare,
} from 'lucide-react';

export interface AdminMessage {
  id: string;
  text: string;
  senderName?: string;
  timestamp: number;
  ip?: string;
  userAgent?: string;
}

interface AdminVaultDashboardProps {
  authCode: string;
  onClose: () => void;
}

export const AdminVaultDashboard: React.FC<AdminVaultDashboardProps> = ({
  authCode,
  onClose,
}) => {
  const [messages, setMessages] = useState<AdminMessage[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const fetchMessages = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoading(true);
      else setRefreshing(true);
      setErrorMessage('');

      const res = await fetch('/api/admin/vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authCode }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to authenticate Admin Vault.');
      }

      setMessages(data.messages || []);
      setLastUpdated(new Date());
    } catch (err: any) {
      setErrorMessage(err.message || 'Error fetching vault messages.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authCode]);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current));
    }, 2000);
  };

  const handleDeleteMessage = async (id: string) => {
    try {
      const res = await fetch('/api/admin/vault/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authCode, id }),
      });
      const data = await res.json();
      if (data.success) {
        setMessages((prev) => prev.filter((m) => m.id !== id));
      }
    } catch (err) {
      console.error('Delete message failed:', err);
    }
  };

  const handleClearAll = async () => {
    try {
      const res = await fetch('/api/admin/vault/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authCode }),
      });
      const data = await res.json();
      if (data.success) {
        setMessages([]);
        setConfirmClearAll(false);
      }
    } catch (err) {
      console.error('Clear all failed:', err);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto space-y-6">
      {/* Top Vault Header */}
      <div className="bg-slate-900/90 backdrop-blur-xl rounded-3xl border border-amber-500/30 p-6 sm:p-8 shadow-[0_0_35px_rgba(245,158,11,0.12)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold text-white tracking-tight">Admin Vault Inbox</h2>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  {authCode}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Persistent storage for all notes submitted via drop code{' '}
                <code className="text-amber-400 font-mono">D1234D</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchMessages(true)}
              disabled={refreshing}
              className="p-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-300 hover:text-white border border-slate-700/60 transition-all cursor-pointer"
              title="Refresh messages"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
            </button>

            <button
              onClick={onClose}
              className="flex items-center gap-1.5 py-2.5 px-4 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-400 border border-slate-700 hover:border-red-500/40 transition-all cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock & Exit
            </button>
          </div>
        </div>

        {/* Stats & Actions Bar */}
        <div className="pt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 text-xs">
            <div className="bg-slate-950/60 border border-slate-800 px-3.5 py-1.5 rounded-xl flex items-center gap-2">
              <span className="text-slate-400">Total Notes:</span>
              <span className="font-bold text-white font-mono text-sm">{messages.length}</span>
            </div>
            <div className="text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>Synced {lastUpdated.toLocaleTimeString()}</span>
            </div>
          </div>

          {messages.length > 0 && (
            <div>
              {confirmClearAll ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-red-400 font-medium">Delete all notes permanently?</span>
                  <button
                    onClick={handleClearAll}
                    className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Yes, Clear All
                  </button>
                  <button
                    onClick={() => setConfirmClearAll(false)}
                    className="px-3 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmClearAll(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs text-red-400/80 hover:text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 transition-all cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All Notes
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Error state */}
      {errorMessage && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-4 flex items-center gap-3 text-red-400 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Loading state */}
      {loading ? (
        <div className="bg-slate-900/60 rounded-3xl border border-slate-800 p-12 text-center space-y-3">
          <RefreshCw className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
          <p className="text-xs text-slate-400 font-medium">Unlocking and loading Vault records...</p>
        </div>
      ) : messages.length === 0 ? (
        /* Empty state */
        <div className="bg-slate-900/60 rounded-3xl border border-slate-800 p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-slate-800/60 border border-slate-700/60 flex items-center justify-center text-slate-400 mx-auto">
            <MessageSquare className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white">No Notes in Vault</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Any user who enters code <code className="text-amber-400 font-mono">D1234D</code> can drop an inbox note. Submitted notes will appear here chronologically.
            </p>
          </div>
        </div>
      ) : (
        /* Chronological Message List */
        <div className="space-y-3">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className="bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-800/80 hover:border-slate-700 p-5 space-y-3 transition-all shadow-md group"
            >
              {/* Note Metadata Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-800/60 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1 text-slate-300 font-medium">
                    <User className="w-3.5 h-3.5 text-amber-400" />
                    {msg.senderName || 'Anonymous Drop'}
                  </span>

                  <span className="text-slate-600">•</span>

                  <span className="text-slate-500 font-mono text-[11px]">
                    {new Date(msg.timestamp).toLocaleString()}
                  </span>

                  {msg.ip && (
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-400">
                      IP: {msg.ip}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => handleCopyText(msg.id, msg.text)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-medium border border-slate-700 transition-all cursor-pointer"
                    title="Copy note text"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400 font-semibold">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => handleDeleteMessage(msg.id)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-all cursor-pointer"
                    title="Delete note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Message Content */}
              <div className="text-sm text-slate-200 whitespace-pre-wrap break-words font-sans leading-relaxed selection:bg-amber-500 selection:text-black">
                {msg.text}
              </div>

              {/* User Agent Subtext if available */}
              {msg.userAgent && (
                <div className="pt-2 text-[10px] text-slate-500 font-mono truncate flex items-center gap-1">
                  <Laptop className="w-3 h-3 shrink-0" />
                  <span className="truncate">{msg.userAgent}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
