import React, { useState } from 'react';
import {
  Check,
  Sparkles,
  Building,
} from 'lucide-react';
import { Modal } from './ui/Modal.js';
import { Button } from './ui/Button.js';
import { useToast } from './ui/Toast.js';

interface PricingModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PricingModal: React.FC<PricingModalProps> = ({ isOpen, onClose }) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const { showToast } = useToast();

  const handleProCheckout = (planName: string) => {
    setCheckoutNotice(
      `Redirecting to secure Stripe Checkout for DirectTransfer ${planName}...`
    );
    showToast(`Initiating checkout for ${planName}...`, 'info');
    setTimeout(() => {
      setCheckoutNotice(null);
      onClose();
      showToast(`Stripe Simulator: DirectTransfer ${planName} unlocked!`, 'success');
    }, 1800);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="4xl"
      title="Beam Bigger, Faster & Smarter"
      subtitle="Flexible plans for content creators, agencies, and enterprise teams"
      badge={
        <span className="text-[10px] font-mono uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full">
          Save 25% Annually
        </span>
      }
    >
      <div className="space-y-6">
        {/* Billing Cycle Segmented Switcher */}
        <div className="flex justify-center">
          <div className="inline-flex items-center p-1 rounded-md bg-surface border border-border-strong select-none">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors duration-hover cursor-pointer ${
                billingCycle === 'monthly'
                  ? 'bg-surface-raised text-text-1 shadow-elevation-sm'
                  : 'text-text-3 hover:text-text-1'
              }`}
            >
              Monthly Billing
            </button>
            <button
              onClick={() => setBillingCycle('annual')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-semibold transition-colors duration-hover cursor-pointer ${
                billingCycle === 'annual'
                  ? 'bg-gradient-to-r from-emerald-500 to-green-600 text-slate-950 font-bold shadow-elevation-sm'
                  : 'text-text-3 hover:text-text-1'
              }`}
            >
              <span>Annual Billing</span>
              <span className="text-[10px] font-mono uppercase px-1 py-0.2 rounded bg-black/20 text-slate-950">
                -25%
              </span>
            </button>
          </div>
        </div>

        {checkoutNotice && (
          <div className="p-3 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs text-center font-medium animate-enter">
            {checkoutNotice}
          </div>
        )}

        {/* Pricing Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Free Tier */}
          <div className="flex flex-col justify-between p-5 rounded-lg bg-surface border border-border-subtle">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-text-1">Free Ephemeral</h3>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-surface-raised text-text-3">
                  Current
                </span>
              </div>
              <div className="mb-4">
                <span className="text-2xl font-bold font-mono text-text-1">$0</span>
                <span className="text-xs text-text-3"> / forever</span>
              </div>
              <ul className="space-y-2 text-xs text-text-2 mb-6">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Up to 10 GB per transfer</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>AES-256-GCM client encryption</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>15-minute ephemeral room TTL</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Full folder drag & drop</span>
                </li>
              </ul>
            </div>
            <Button variant="secondary" size="md" disabled className="w-full">
              Active Tier
            </Button>
          </div>

          {/* Pro Tier (Featured) */}
          <div className="relative flex flex-col justify-between p-5 rounded-lg bg-surface-raised border border-emerald-500/40 shadow-elevation-md">
            <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-bold text-[10px] uppercase font-mono tracking-wider shadow-elevation-sm">
              Most Popular
            </div>
            <div>
              <div className="flex items-center justify-between mb-3 mt-1">
                <h3 className="text-sm font-bold text-text-1 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  DirectTransfer Pro
                </h3>
              </div>
              <div className="mb-4">
                <span className="text-2xl font-bold font-mono text-emerald-400">
                  {billingCycle === 'annual' ? '$9' : '$12'}
                </span>
                <span className="text-xs text-text-3"> / month</span>
              </div>
              <ul className="space-y-2 text-xs text-text-2 mb-6">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="font-semibold text-text-1">100 GB per beam transfer</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Extended 7-day room persistence</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Custom brand subdomain & logo</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Password protection & self-destruct</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Dedicated high-speed global relay</span>
                </li>
              </ul>
            </div>
            <Button
              variant="primary"
              size="md"
              className="w-full"
              onClick={() => handleProCheckout('Pro')}
            >
              Upgrade to Pro
            </Button>
          </div>

          {/* Business / Enterprise Tier */}
          <div className="flex flex-col justify-between p-5 rounded-lg bg-surface border border-border-subtle">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-text-1 flex items-center gap-1.5">
                  <Building className="w-4 h-4 text-cyan-400" />
                  Enterprise Team
                </h3>
              </div>
              <div className="mb-4">
                <span className="text-2xl font-bold font-mono text-text-1">
                  {billingCycle === 'annual' ? '$29' : '$39'}
                </span>
                <span className="text-xs text-text-3"> / month</span>
              </div>
              <ul className="space-y-2 text-xs text-text-2 mb-6">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Unlimited file sizes</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Multi-seat team workspace</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>Custom TURN relay deployment</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>SOC2 & HIPAA compliance export</span>
                </li>
              </ul>
            </div>
            <Button
              variant="cyan"
              size="md"
              className="w-full"
              onClick={() => handleProCheckout('Enterprise')}
            >
              Contact Sales
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
