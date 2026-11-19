import React, { useState } from 'react';
import { CheckCircle, AlertTriangle } from 'lucide-react';
import { Modal } from './ui/Modal.js';

export type LegalModalTab = 'privacy' | 'terms' | 'security' | 'about' | 'dmca';

interface LegalModalProps {
  isOpen: boolean;
  initialTab?: LegalModalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  initialTab = 'privacy',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalModalTab>(initialTab);

  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="2xl"
      title="Trust, Legal & Compliance"
      subtitle="Zero-Knowledge architecture, terms of service & security commitments"
      badge={
        <span className="text-[10px] font-mono uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full font-bold">
          Verified E2EE
        </span>
      }
    >
      <div className="space-y-4">
        {/* Tab Switcher */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-surface border border-border-subtle text-xs">
          {[
            { id: 'privacy', label: 'Privacy Policy' },
            { id: 'security', label: 'Security & E2EE' },
            { id: 'terms', label: 'Terms of Service' },
            { id: 'about', label: 'About DirectTransfer' },
            { id: 'dmca', label: 'Abuse & DMCA' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as LegalModalTab)}
              className={`flex-1 py-1.5 px-2 rounded-sm font-semibold transition-colors duration-hover cursor-pointer text-center text-nowrap ${
                activeTab === tab.id
                  ? 'bg-surface-raised text-text-1 shadow-elevation-sm border border-border-strong'
                  : 'text-text-3 hover:text-text-1'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="text-xs text-text-2 space-y-3 leading-relaxed max-h-[60vh] overflow-y-auto pr-1 custom-scrollbar">
          {activeTab === 'privacy' && (
            <div className="space-y-3 animate-enter">
              <h4 className="font-bold text-text-1 text-sm">Zero-Knowledge Ephemeral Data Policy</h4>
              <p>
                DirectTransfer was built from day one on a strict zero-knowledge architecture. We believe that files transferred between people belong exclusively to them.
              </p>
              <div className="p-3.5 rounded-lg bg-surface-raised border border-border-subtle space-y-2">
                <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  <span>Zero Server Disk Storage: Absolutely no file or message content is ever saved to server disk or persistent storage.</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  <span>Zero User Profiling: No accounts, no email addresses, no tracking IDs.</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  <span>No Cookie Tracking: We use only local browser storage for interface preferences.</span>
                </div>
              </div>
              <p className="text-text-3">
                Signaling metadata (room IDs and 6-digit codes) are maintained in volatile server memory solely for the duration of the active transfer session and are immediately erased once the room is closed or times out.
              </p>
            </div>
          )}

          {activeTab === 'security' && (
            <div className="space-y-3 animate-enter">
              <h4 className="font-bold text-text-1 text-sm">Cryptographic Specifications & Threat Model</h4>
              <p>
                DirectTransfer uses standard, non-proprietary cryptographic primitives implemented via the W3C Web Cryptography API natively built into modern browsers.
              </p>
              <div className="p-3.5 rounded-lg bg-surface-raised border border-border-subtle space-y-1.5 font-mono text-[11px]">
                <p>• Symmetric Encryption: AES-256-GCM (Authenticated Encryption with Associated Data)</p>
                <p>• Ephemeral Key Agreement: ECDH (Curve P-256 / secp256r1)</p>
                <p>• Password Protection KDF: PBKDF2 (100,000 iterations, SHA-256 HMAC)</p>
                <p>• Initialization Vectors: Fresh 96-bit cryptographically random IV per packet</p>
                <p>• Transport Security: TLS 1.3 + WebRTC DTLS / SRTP (UDP) with dynamic TURN relay</p>
              </div>
              <p className="text-text-3">
                Because encryption keys exist exclusively in browser RAM and in the URL hash fragment (#key=...), our signaling infrastructure cannot inspect, read, or alter payloads.
              </p>
            </div>
          )}

          {activeTab === 'terms' && (
            <div className="space-y-3 animate-enter">
              <h4 className="font-bold text-text-1 text-sm">Terms of Service</h4>
              <p>
                By accessing or using DirectTransfer, you agree to comply with all applicable local, national, and international laws and regulations.
              </p>
              <div className="p-3 rounded-lg bg-surface-raised border border-border-subtle space-y-2">
                <p><strong>Permitted Use:</strong> DirectTransfer is provided for lawful personal, educational, and professional file transmission between consenting individuals and devices.</p>
                <p><strong>Prohibited Conduct:</strong> You may not use DirectTransfer to transmit malware, illicit child exploitation material, stolen credentials, or copyrighted material without appropriate rights.</p>
                <p><strong>Service Availability:</strong> DirectTransfer is provided on an "as is" and "as available" basis without warranties of uninterrupted transmission.</p>
              </div>
            </div>
          )}

          {activeTab === 'about' && (
            <div className="space-y-3 animate-enter">
              <h4 className="font-bold text-text-1 text-sm">About DirectTransfer</h4>
              <p>
                DirectTransfer was created to solve a universal frustration: sending large files between different operating systems is needlessly painful.
              </p>
              <p>
                AirDrop is restricted to Apple hardware. Nearby Share is restricted to Android/Windows. Cloud storage providers (Google Drive, Dropbox, WeTransfer) require invasive accounts, enforce low storage quotas, and store unencrypted files on third-party servers.
              </p>
              <p>
                DirectTransfer combines modern browser technologies (WebRTC, WebCrypto, and the Origin Private File System) to create a seamless, zero-login, peer-to-peer file transfer engine that works on any screen.
              </p>
            </div>
          )}

          {activeTab === 'dmca' && (
            <div className="space-y-3 animate-enter">
              <h4 className="font-bold text-text-1 text-sm">Abuse & DMCA Notice</h4>
              <p>
                DirectTransfer operates as an ephemeral real-time conduit without persistent server storage or caching. Because files are streamed directly between peers and are never stored on our servers, DirectTransfer does not host or retain infringing material.
              </p>
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 space-y-1.5">
                <p className="font-semibold flex items-center gap-1.5 text-rose-400">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Reporting Abuse or Network Interference
                </p>
                <p className="text-[11px] leading-relaxed">
                  To report any automated abuse, denial of service attempts, or network interference, please contact our security desk: <code>security@directtransfer.in</code>.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
