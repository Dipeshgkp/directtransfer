import React, { useEffect, useState } from 'react';
import { Shield, Zap, RefreshCw, Clock, CheckCircle2, AlertCircle } from 'lucide-react';
import { ConnectionStatus, TransportMode } from '../types.js';

interface StatusBadgeProps {
  status: ConnectionStatus;
  mode: TransportMode;
  expiresAt?: number;
  onExpire?: () => void;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  mode,
  expiresAt,
  onExpire,
}) => {
  const [timeLeft, setTimeLeft] = useState<string>('10:00');
  const [secondsRemaining, setSecondsRemaining] = useState<number>(600);

  useEffect(() => {
    if (!expiresAt) return;

    const updateTimer = () => {
      const now = Date.now();
      const diffSec = Math.max(0, Math.floor((expiresAt - now) / 1000));
      setSecondsRemaining(diffSec);

      const mins = Math.floor(diffSec / 60);
      const secs = diffSec % 60;
      setTimeLeft(`${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`);

      if (diffSec <= 0 && onExpire && status !== 'transferring' && status !== 'completed') {
        onExpire();
      }
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [expiresAt, onExpire]);

  const renderBadge = () => {
    switch (status) {
      case 'waiting':
        return (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30 text-xs font-medium">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            Waiting for receiver...
          </div>
        );

      case 'connecting':
        return (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/30 text-xs font-medium">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            Negotiating connection...
          </div>
        );

      case 'connected':
      case 'transferring':
        if (mode === 'p2p') {
          return (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-xs font-semibold shadow-[0_0_12px_rgba(34,197,94,0.25)]">
              <Zap className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
              Connected via Direct P2P
            </div>
          );
        } else {
          return (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/30 text-xs font-semibold shadow-[0_0_12px_rgba(6,182,212,0.25)]">
              <Shield className="w-3.5 h-3.5 text-cyan-400" />
              Connected via E2EE Relay
            </div>
          );
        }

      case 'completed':
        return (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-xs font-semibold">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Transfer Complete
          </div>
        );

      case 'expired':
        return (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/30 text-xs font-medium">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
            Room Expired
          </div>
        );

      case 'error':
        return (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/30 text-xs font-medium">
            <AlertCircle className="w-3.5 h-3.5 text-red-400" />
            Transfer Interrupted
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 backdrop-blur-md p-2.5 px-4 rounded-xl border border-slate-800/80">
      <div className="flex items-center gap-2">
        {renderBadge()}
      </div>

      {expiresAt && status !== 'completed' && status !== 'expired' && (
        <div className={`flex items-center gap-1.5 text-xs font-mono px-2.5 py-1 rounded-lg border ${
          status === 'transferring'
            ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
            : secondsRemaining < 120
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-400 animate-pulse'
              : 'bg-surface-raised border-border-strong text-text-2'
        }`}>
          <Clock className={`w-3.5 h-3.5 shrink-0 ${status === 'transferring' ? 'text-cyan-400' : 'text-text-3'}`} />
          <span>{status === 'transferring' ? 'Active Beam:' : 'Room TTL:'}</span>
          <span className="font-semibold text-text-1 tracking-wider">
            {status === 'transferring' && secondsRemaining <= 0 ? 'Streaming...' : timeLeft}
          </span>
        </div>
      )}
    </div>
  );
};
