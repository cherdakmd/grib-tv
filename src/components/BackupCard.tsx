"use client";

import { useRef, useState } from "react";
import { DatabaseBackup, Download, Loader2, TriangleAlert, Upload } from "lucide-react";
import { cn } from "@/lib/game";

/**
 * Резервная копия локальной базы: скачать JSON и восстановить из него.
 * Секреты интеграций в файл не попадают — только грибы, эффекты, журнал,
 * донаты, цели, награды и безопасная часть настроек.
 */
export default function BackupCard({ authed }: { authed: boolean }) {
  const [file, setFile] = useState<{ name: string; data: unknown; counts?: Record<string, number> } | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState<null | "download" | "restore">(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setNotice(null);
    try {
      const text = await f.text();
      const data = JSON.parse(text) as { app?: string; counts?: Record<string, number> };
      if (data.app !== "grib-tv") throw new Error("Это не файл Гриб.TV — ожидается поле \"app\": \"grib-tv\".");
      setFile({ name: f.name, data, counts: data.counts });
    } catch (e) {
      setFile(null);
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Не удалось прочитать файл." });
    }
  };

  const restore = async () => {
    if (!file) return;
    setBusy("restore");
    setNotice(null);
    try {
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm, data: file.data }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      const r = j.restored ?? {};
      setNotice({
        tone: "ok",
        text: `Восстановлено: грибов ${r.mushrooms ?? 0}, событий ${r.events ?? 0}, донатов ${r.donations ?? 0}, целей ${r.goals ?? 0}. Обновите страницу.`,
      });
      setFile(null);
      setConfirm("");
      if (inputRef.current) inputRef.current.value = "";
    } catch (e) {
      setNotice({ tone: "err", text: e instanceof Error ? e.message : "Восстановление не удалось." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grib-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-tea-500/12 text-tea-700">
          <DatabaseBackup size={17} />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-[1.02rem] font-black text-tea-950">Резервная копия</h3>
          <p className="text-[0.7rem] font-bold text-tea-800/60">
            Вся база — локально. Перед переустановкой сохраните JSON: грибы, эффекты, журнал, донаты, цели.
          </p>
        </div>
        <a
          href="/api/backup"
          className={cn(
            "ml-auto inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-3.5 py-2 text-[0.74rem] font-extrabold text-cream-50 transition hover:bg-tea-800",
            !authed && "pointer-events-none opacity-50",
          )}
          onClick={() => setBusy("download")}
        >
          {busy === "download" ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          Скачать копию
        </a>
      </div>

      <div className="mt-3.5 rounded-xl border border-dashed border-tea-700/20 bg-cream-50/70 p-3">
        <label className="field-label !text-[0.64rem]" htmlFor="backup-file">
          Восстановить из файла
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="backup-file"
            ref={inputRef}
            type="file"
            accept="application/json,.json"
            disabled={!authed || busy !== null}
            onChange={(e) => void pick(e.target.files?.[0])}
            className="min-w-0 flex-1 rounded-xl border border-tea-700/15 bg-white px-3 py-2 text-[0.76rem] font-semibold text-tea-900 file:mr-2 file:rounded-lg file:border-0 file:bg-tea-950 file:px-2.5 file:py-1.5 file:text-[0.7rem] file:font-extrabold file:text-cream-50"
          />
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="ВОССТАНОВИТЬ"
            disabled={!file || busy !== null}
            className="w-full rounded-xl border border-tea-700/15 bg-white px-3 py-2 font-mono text-[0.74rem] font-bold uppercase text-tea-950 outline-none focus:border-berry/60 sm:w-[11rem]"
            aria-label="Подтверждение восстановления"
          />
          <button
            type="button"
            onClick={() => void restore()}
            disabled={!file || confirm.trim().toUpperCase() !== "ВОССТАНОВИТЬ" || busy !== null}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-berry px-3.5 py-2 text-[0.74rem] font-extrabold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {busy === "restore" ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            Заменить данные
          </button>
        </div>

        {file && (
          <p className="mt-2 text-[0.7rem] font-bold text-tea-800/65">
            {file.name}
            {file.counts && (
              <span className="ml-1 font-semibold text-tea-800/50">
                · грибов {file.counts.mushrooms ?? 0}, событий {file.counts.events ?? 0}, донатов {file.counts.donations ?? 0}
              </span>
            )}
          </p>
        )}

        <p className="mt-2 flex items-start gap-1.5 text-[0.68rem] font-semibold leading-relaxed text-tea-800/55">
          <TriangleAlert size={12} className="mt-0.5 shrink-0 text-berry" />
          Восстановление заменяет текущие грибы, эффекты, журнал и донаты содержимым файла. Настройки интеграций и
          секреты не затрагиваются.
        </p>
      </div>

      {notice && (
        <p
          className={cn(
            "mt-2.5 rounded-xl px-3 py-2 text-[0.76rem] font-bold",
            notice.tone === "ok" ? "bg-leaf/12 text-[#3f6b28]" : "bg-berry/10 text-berry",
          )}
        >
          {notice.text}
        </p>
      )}

      {!authed && <p className="mt-2 text-[0.72rem] font-bold text-berry">Войдите в аккаунт, чтобы работать с копией.</p>}
    </div>
  );
}
