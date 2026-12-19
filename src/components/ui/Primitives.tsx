import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import type { ToastMessage } from '../../types.ts';

export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="28" height="28" rx="7" fill="#385E4D" />
      <rect x="6" y="7" width="16" height="3.2" rx="1.2" fill="#FFFFFF" />
      <rect x="12.4" y="10.2" width="3.2" height="10.8" rx="1.2" fill="#FFFFFF" />
      <rect x="6.5" y="13.8" width="4.2" height="3.2" rx="1.2" fill="#DCE8DE" />
      <rect x="17.3" y="13.8" width="4.2" height="3.2" rx="1.2" fill="#719980" />
    </svg>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const sizes = {
    sm: 'px-3 py-1.5 text-[12.5px]',
    md: 'px-4 py-2 text-[13px]',
  };
  const variants = {
    primary: 'bg-[#385E4D] text-white hover:bg-[#2d4d3f]',
    secondary: 'bg-white text-[#263C33] border border-[#E1E7E3] hover:bg-[#F6F8F7]',
    ghost: 'text-[#6B7971] hover:text-[#263C33] hover:bg-[#EDF2EF]',
    danger: 'bg-[#B95656] text-white hover:bg-[#a24747]',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-white border border-[#E1E7E3] rounded-[10px] ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#E1E7E3] mb-6">
      <div className="min-w-0">
        <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.02em] text-[#263C33]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-[13px] text-[#6B7971] mt-1">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

// Quiet unboxed typographic status label (no pill capsules!)
export function StatusText({ status }: { status: string }) {
  const norm = status.toLowerCase();
  let color = 'text-[#6B7971]';
  let label = status.replace(/_/g, ' ');
  label = label.charAt(0).toUpperCase() + label.slice(1);

  if (['active', 'present', 'approved', 'completed', 'verified', 'hired', 'open', 'on_track', 'strong_hire', 'hire'].includes(norm)) {
    color = 'text-[#43865F]';
  } else if (['pending', 'late', 'onboarding', 'in_progress', 'screening', 'interview', 'offer', 'self_submitted', 'at_risk', 'draft', 'paused', 'hold', 'half_day'].includes(norm)) {
    color = 'text-[#B9873C]';
  } else if (['rejected', 'absent', 'inactive', 'archived', 'cancelled', 'revoked', 'no_hire', 'closed'].includes(norm)) {
    color = 'text-[#B95656]';
  }

  return (
    <span className={`inline-flex items-center text-[12.5px] font-medium whitespace-nowrap ${color}`}>
      {label}
    </span>
  );
}

export function Avatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizes = {
    sm: 'w-7 h-7 text-[11px]',
    md: 'w-9 h-9 text-[12px]',
    lg: 'w-14 h-14 text-[16px]',
  };
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'U';

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizes[size]} rounded-full object-cover object-top border border-[#E1E7E3] shrink-0`}
        onError={(e) => {
          (e.currentTarget as HTMLImageElement).style.display = 'none';
        }}
      />
    );
  }

  return (
    <div
      className={`${sizes[size]} rounded-full bg-[#DCE8DE] text-[#263C33] font-semibold inline-flex items-center justify-center shrink-0 select-none`}
      aria-label={name}
    >
      {initials}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="w-10 h-10 rounded-lg bg-[#EDF2EF] text-[#385E4D] flex items-center justify-center mb-3">
        {icon}
      </div>
      <h3 className="text-[15px] font-semibold text-[#263C33]">{title}</h3>
      <p className="text-[13px] text-[#6B7971] max-w-sm mt-1">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-[#E1E7E3]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-3.5 animate-pulse">
          <div className="w-8 h-8 rounded-full bg-[#EDF2EF] shrink-0" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3.5 w-44 rounded bg-[#EDF2EF]" />
            <div className="h-2.5 w-28 rounded bg-[#F1F5F2]" />
          </div>
          <div className="h-3 w-20 rounded bg-[#EDF2EF] hidden sm:block" />
          <div className="h-3 w-16 rounded bg-[#EDF2EF]" />
        </div>
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#263C33]/30"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full ${maxWidth} bg-white border border-[#E1E7E3] rounded-[10px] max-h-[90vh] flex flex-col`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E1E7E3]">
          <div>
            <h2 className="text-[17px] font-semibold text-[#263C33]">{title}</h2>
            {subtitle && <p className="text-[12.5px] text-[#6B7971] mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-[#6B7971] hover:text-[#263C33] hover:bg-[#F6F8F7] cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 py-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto flex items-start gap-2.5 bg-white border border-[#E1E7E3] rounded-[10px] px-4 py-3 text-[13px] text-[#263C33] shadow-sm"
        >
          {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#43865F] shrink-0 mt-0.5" />}
          {t.type === 'error' && <AlertCircle className="w-4 h-4 text-[#B95656] shrink-0 mt-0.5" />}
          {t.type === 'info' && <Info className="w-4 h-4 text-[#385E4D] shrink-0 mt-0.5" />}
          <span className="flex-1">{t.text}</span>
          <button
            onClick={() => onDismiss(t.id)}
            className="text-[#6B7971] hover:text-[#263C33] cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Field({
  label,
  error,
  children,
  hint,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[12.5px] font-medium text-[#263C33]">{label}</span>
      {children}
      {hint && !error && <span className="block text-[11.5px] text-[#6B7971]">{hint}</span>}
      {error && <span className="block text-[11.5px] text-[#B95656]">{error}</span>}
    </label>
  );
}

export const inputClass =
  'w-full px-3 py-2 text-[13px] bg-white border border-[#E1E7E3] rounded-lg text-[#263C33] placeholder:text-[#8E9B94] focus:border-[#385E4D] focus:outline-none disabled:bg-[#F6F8F7]';
