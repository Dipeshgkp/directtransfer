import React, { useState, useEffect } from 'react';
import { Smartphone, Monitor, ShieldCheck, Zap, HardDriveDownload } from 'lucide-react';
import { SenderView } from './components/SenderView.js';
import { ReceiverView } from './components/ReceiverView.js';

export const App: React.FC = () => {
  const [mode, setMode] = useState<'send' | 'receive'>('send');
  const [initialCode, setInitialCode] = useState<string>('');
  const [initialKey, setInitialKey] = useState<string>('');

  useEffect(() => {
    // 1. Check URL search parameters (?code=...)
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code');

    // 2. Check URL hash fragment (#key=...)
    const hash = window.location.hash;
    let keyParam = '';
    if (hash && hash.includes('key=')) {
      const match = hash.match(/key=([^&]+)/);
      if (match && match[1]) {
        keyParam = match[1];
      }
    }

    if (codeParam) {
      setInitialCode(codeParam);
      setMode('receive');
    }
    if (keyParam) {
      setInitialKey(keyParam);
    }
  }, []);

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col selection:bg-emerald-500 selection:text-black">
      {/* Background glowing effects */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[700px] h-[350px] bg-emerald-500/10 rounded-full blur-[140px]" />
        <div className="absolute top-1/3 -left-40 w-[500px] h-[300px] bg-cyan-500/10 rounded-full blur-[120px]" />
      </div>

      {/* Top Navigation / Brand */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-4 py-6 sm:py-8 flex items-center justify-between border-b border-slate-800/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-cyan-400 flex items-center justify-center shadow-[0_0_20px_rgba(34,197,94,0.35)]">
            <Zap className="w-5 h-5 text-slate-950 fill-slate-950" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-1.5">
              DropBeam
              <span className="text-[10px] font-mono uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded-md">
                E2EE
              </span>
            </h1>
            <p className="text-xs text-slate-400">Zero-Login Ephemeral File Transfer</p>
          </div>
        </div>

        {/* Feature Pills */}
        <div className="hidden md:flex items-center gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-1.5 bg-slate-900/60 border border-slate-800 px-3 py-1.5 rounded-full">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>AES-256-GCM</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-900/60 border border-slate-800 px-3 py-1.5 rounded-full">
            <HardDriveDownload className="w-3.5 h-3.5 text-cyan-400" />
            <span>Zero Disk Persistence</span>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-4 py-8 sm:py-12 flex flex-col items-center">
        {/* Mode Selector Toggle */}
        <div className="inline-flex p-1.5 bg-slate-900/90 backdrop-blur-md rounded-2xl border border-slate-800 shadow-xl mb-8 sm:mb-10">
          <button
            onClick={() => setMode('send')}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all duration-200 cursor-pointer ${
              mode === 'send'
                ? 'bg-gradient-to-r from-emerald-500 to-green-600 text-slate-950 shadow-[0_0_20px_rgba(34,197,94,0.35)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            Send Files (Mobile)
          </button>

          <button
            onClick={() => setMode('receive')}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-semibold text-xs sm:text-sm transition-all duration-200 cursor-pointer ${
              mode === 'receive'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-[0_0_20px_rgba(6,182,212,0.35)]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Monitor className="w-4 h-4" />
            Receive Files (Desktop)
          </button>
        </div>

        {/* View Rendering */}
        <div className="w-full">
          {mode === 'send' ? (
            <SenderView />
          ) : (
            <ReceiverView initialCode={initialCode} initialKey={initialKey} />
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full border-t border-slate-800/60 py-6 text-center text-xs text-slate-500">
        <div className="max-w-5xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p>
            DropBeam — Built for students & public college workstations. Ephemeral 10m TTL.
          </p>
          <p className="font-mono text-slate-600 text-[11px]">
            Hybrid WebRTC DataChannel · Socket E2EE Relay Fallback
          </p>
        </div>
      </footer>
    </div>
  );
};
