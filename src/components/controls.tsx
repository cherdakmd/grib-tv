"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, Loader2, Power, Trash2 } from "lucide-react";
import { cn } from "@/lib/game";

// ---------------------------------------------------------------------------
// Two-step delete button with inline confirmation.
// ---------------------------------------------------------------------------
export function DeleteButton({
  endpoint,
  redirectTo,
  label = "Удалить",
  className,
  compact = false,
}: {
  endpoint: string;
  redirectTo?: string;
  label?: string;
  className?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onDelete = async () => {
    if (!armed) {
      setArmed(true);
      timer.current = setTimeout(() => setArmed(false), 3200);
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch(endpoint, { method: "DELETE" });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Ошибка удаления (${res.status})`);
      }
      if (timer.current) clearTimeout(timer.current);
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка удаления");
      setPending(false);
      setArmed(false);
    }
  };

  return (
    <span className={cn("inline-flex flex-col items-end gap-1", className)}>
      <button
        type="button"
        onClick={onDelete}
        disabled={pending}
        aria-label={label}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition active:scale-95 disabled:opacity-60",
          compact ? "h-9 w-9 text-[0.72rem]" : "px-3.5 py-2 text-[0.78rem]",
          armed
            ? "bg-berry text-white shadow-[0_10px_26px_-10px_rgba(217,72,102,0.9)] hover:brightness-110"
            : "border border-berry/25 bg-berry/[0.07] text-berry hover:bg-berry hover:text-white",
        )}
      >
        {pending ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
        {!compact && (armed ? "Точно удалить?" : label)}
      </button>
      {error && <span className="max-w-[220px] text-right text-[0.66rem] font-bold text-berry">{error}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------
// "Put this mushroom on the live simulator" toggle.
// ---------------------------------------------------------------------------
export function ActiveToggle({ id, active }: { id: string; active: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [value, setValue] = useState(active);
  const [prevActive, setPrevActive] = useState(active);

  // Синхронизация с пропсом без эффекта (паттерн React «adjusting state on prop change»).
  if (prevActive !== active) {
    setPrevActive(active);
    setValue(active);
  }

  const toggle = async () => {
    setPending(true);
    const next = !value;
    setValue(next);
    try {
      const res = await fetch(`/api/mushrooms/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: next }),
      });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setValue(!next);
    } finally {
      setPending(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[0.78rem] font-extrabold transition active:scale-95 disabled:opacity-60",
        value
          ? "bg-leaf text-white shadow-[0_10px_26px_-12px_rgba(95,143,62,0.9)] hover:brightness-105"
          : "border border-leaf/30 bg-leaf/[0.08] text-[#47702e] hover:bg-leaf hover:text-white",
      )}
    >
      {pending ? <Loader2 size={15} className="animate-spin" /> : <Power size={15} />}
      {value ? "В эфире" : "В эфир"}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Copy-to-clipboard button.
// ---------------------------------------------------------------------------
export function CopyButton({
  text,
  className,
  children,
  tone = "light",
}: {
  text: string;
  className?: string;
  children?: ReactNode;
  tone?: "light" | "onDark";
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[0.72rem] font-extrabold transition active:scale-95",
        tone === "light"
          ? "border-tea-700/20 bg-white/80 text-tea-800 hover:border-tea-400 hover:text-tea-700"
          : "border-white/25 bg-white/10 text-white hover:bg-white/20",
        className,
      )}
    >
      {copied ? <Check size={14} className={tone === "onDark" ? "text-[#b6f58a]" : "text-leaf"} /> : <Copy size={14} />}
      {children ?? (copied ? "Скопировано" : "Копировать")}
    </button>
  );
}
