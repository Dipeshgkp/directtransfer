import React, { useState } from 'react';
import { Send, CheckCircle2, AlertCircle, ArrowLeft, Shield } from 'lucide-react';

interface NoteDropComposerProps {
  onClose: () => void;
  onSuccess?: () => void;
}

export const NoteDropComposer: React.FC<NoteDropComposerProps> = ({
  onClose,
  onSuccess,
}) => {
  const [text, setText] = useState<string>('');
  const [senderName, setSenderName] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isDelivered, setIsDelivered] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const MAX_CHARS = 2000;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setErrorMessage('Please type a message before sending.');
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMessage('');

      const res = await fetch('/api/admin/drop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          senderName: senderName.trim() || undefined,
          code: 'D1234D',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to deliver message.');
      }

      setIsDelivered(true);
      onSuccess?.();
    } catch (err: any) {
      setErrorMessage(err.message || 'Error delivering note.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetForAnother = () => {
    setText('');
    setSenderName('');
    setIsDelivered(false);
    setErrorMessage('');
  };

  return (
    <div className="w-full max-w-xl mx-auto">
      <div className="bg-slate-900/90 backdrop-blur-xl rounded-3xl border border-emerald-500/30 p-6 sm:p-10 shadow-[0_0_35px_rgba(16,185,129,0.12)] space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white tracking-tight">Drop Secret Inbox Note</h2>
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  D1234D
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Direct plain-text drop. Saved securely in the admin vault.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700/80 text-slate-400 hover:text-white transition-all cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Success State */}
        {isDelivered ? (
          <div className="py-8 text-center space-y-5 animate-in fade-in duration-300">
            <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto shadow-[0_0_30px_rgba(16,185,129,0.3)]">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-lg font-bold text-white">Message Delivered!</h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Your note has been securely transmitted and recorded into the admin inbox.
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                onClick={handleResetForAnother}
                className="px-4 py-2.5 rounded-xl font-semibold text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all cursor-pointer"
              >
                Send Another Note
              </button>
              <button
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl font-semibold text-xs bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-slate-950 font-bold shadow-[0_0_20px_rgba(34,197,94,0.3)] transition-all cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Form State */
          <form onSubmit={handleSubmit} className="space-y-5">
            {errorMessage && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-3.5 flex items-center gap-2.5 text-red-400 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Optional Sender Name */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300 flex items-center justify-between">
                <span>Sender Tag / Roll No. (Optional)</span>
                <span className="text-[11px] text-slate-500 font-normal">Leave blank for anonymous</span>
              </label>
              <input
                type="text"
                maxLength={50}
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="e.g. Roll 24 / Mobile Peer"
                className="w-full px-4 py-2.5 text-sm rounded-xl bg-slate-950 border border-slate-800 text-white placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none transition-all"
              />
            </div>

            {/* Message Textarea */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-slate-300">Message / Plain-Text Note</label>
                <span
                  className={`text-[11px] font-mono ${
                    text.length > MAX_CHARS * 0.9 ? 'text-amber-400' : 'text-slate-500'
                  }`}
                >
                  {text.length}/{MAX_CHARS}
                </span>
              </div>
              <textarea
                rows={5}
                maxLength={MAX_CHARS}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Type your message, roll number, instructions, or links here..."
                className="w-full p-4 text-sm rounded-2xl bg-slate-950 border border-slate-800 text-white placeholder:text-slate-600 focus:border-emerald-500/70 focus:outline-none resize-none transition-all leading-relaxed"
                autoFocus
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-3 rounded-xl font-semibold text-xs text-slate-400 hover:text-white bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 transition-all cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isSubmitting || !text.trim()}
                className={`flex-1 flex items-center justify-center gap-2 py-3 px-6 rounded-xl font-semibold text-xs sm:text-sm transition-all ${
                  text.trim() && !isSubmitting
                    ? 'bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-slate-950 font-bold shadow-[0_0_25px_rgba(34,197,94,0.35)] active:scale-[0.99] cursor-pointer'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700/50'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <span className="w-4 h-4 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    Sending to Vault...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    Send to Vault
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
