"use client";

import React, { useEffect, useRef } from "react";
import { Check, ChevronDown, X } from "lucide-react";

interface CustomSelectOption<T extends string | number> {
  value: T;
  label: string;
  sublabel?: string;
}

interface CustomSelectProps<T extends string | number> {
  value: T;
  options: CustomSelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  prefix?: string;
  icon?: React.ReactNode;
  align?: "left" | "right";
  widthClass?: string;
  footerAction?: {
    label: string;
    icon?: React.ReactNode;
    onClick: () => void;
  };
}

export function CustomSelect<T extends string | number>({
  value,
  options,
  onChange,
  placeholder = "Select...",
  prefix,
  icon,
  align = "left",
  widthClass = "w-64",
  footerAction,
}: CustomSelectProps<T>) {
  const [open, setOpen] = React.useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const current = options.find((o) => o.value === value);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
          open
            ? "border-emerald-400 bg-emerald-50 text-slate-900 shadow-sm"
            : "border-emerald-200/80 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/50"
        }`}
      >
        {icon}
        {prefix && <span className="font-mono text-[11px] text-slate-400">{prefix}</span>}
        <span className="max-w-[180px] truncate">{current ? current.label : placeholder}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className={`animate-pop absolute top-full mt-2 z-50 ${widthClass} max-w-[calc(100vw-2rem)] rounded-2xl border border-emerald-200/80 bg-white p-1.5 shadow-[0_20px_50px_rgba(24,58,44,0.16)] ${
              align === "right" ? "right-0" : "left-0"
            }`}
          >
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {options.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">No options available</div>
              ) : (
                options.map((opt) => {
                  const selected = opt.value === value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition cursor-pointer ${
                        selected
                          ? "bg-emerald-50 text-emerald-900 font-semibold"
                          : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{opt.label}</div>
                        {opt.sublabel && <div className="mt-0.5 font-mono text-[10px] text-slate-400">{opt.sublabel}</div>}
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
                    </button>
                  );
                })
              )}
            </div>
            {footerAction && (
              <div className="mt-1.5 border-t border-emerald-100 pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    footerAction.onClick();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                >
                  {footerAction.icon}
                  {footerAction.label}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  trigger: React.ReactNode;
  title: string;
  children: React.ReactNode;
  align?: "left" | "right";
  widthClass?: string;
}

export function CustomPopover({
  open,
  onClose,
  trigger,
  title,
  children,
  align = "left",
  widthClass = "w-80",
}: PopoverProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <div className="relative">
      {trigger}
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={onClose} />
          <div
            className={`animate-pop absolute top-full mt-2 z-50 ${widthClass} max-w-[calc(100vw-2rem)] rounded-2xl border border-emerald-200/80 bg-white shadow-[0_20px_50px_rgba(24,58,44,0.18)] ${
              align === "right" ? "right-0" : "left-0"
            }`}
          >
            <div className="flex items-center justify-between border-b border-emerald-100 px-4 py-3">
              <span className="text-xs font-semibold text-slate-800">{title}</span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1 text-slate-400 hover:bg-emerald-50 hover:text-slate-700 cursor-pointer"
                title="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="p-3.5">{children}</div>
          </div>
        </>
      )}
    </div>
  );
}
