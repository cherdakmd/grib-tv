"use client";

import { useCallback, useState } from "react";
import { Check, Loader2, Save, Send, Trash2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/game";
import type { TelegramStatus } from "@/lib/telegram";

// ===========================================================================
// TelegramCard — уведомления о важном в Telegram.
//
// Всё настраивается вручную и без OAuth: токен от @BotFather и chat id. Карточка
// показывает маску токена (сам токен наружу не отдаётся), время последней
// отправки и последнюю ошибку — чтобы «включено» не значило «не работает».
// ===========================================================================

const TOGGLES: Array<{ key: "onStage" | "onHatch" | "onIllness"; label: string; hint: string }> = [
  { key: "onStage", label: "Новая стадия", hint: "Гриб дорос до следующей ступени" },
  { key: "onHatch", label: "Вылупление", hint: "Спора треснула — питомец родился" },
  { key: "onIllness", label: "Болезни", hint: "Плесень, пересыхание, перекис" },
];

export default function TelegramCard({ initial, authed }: { initial: TelegramStatus; authed: boolean }) {
  const [status, setStatus] = useState<TelegramStatus>(initial);
  const [token, setToken] = useState("");
  const [chatId, setChatId] = useState(initial.chatId);
  const [flags, setFlags] = useState({
    onStage: initial.onStage,
    onHatch: initial.onHatch,
    onIllness: initial.onIllness,
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const call = useCallback(
    async (method: "PUT" | "POST" | "DELETE", body?: Record<string, unknown>, busyKey = "save") => {
      setBusy(busyKey);
      setMessage(null);
      try {
        const res = await fetch("/api/integrations/telegram", {
          method,
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        });
        const j = (await res.json().catch(() => ({}))) as { telegram?: TelegramStatus; error?: string; ok?: boolean };
        if (j.telegram) setStatus(j.telegram);
        if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
        return j;
      } catch (err) {
        setMessage({ tone: "err", text: err instanceof Error ? err.message : "Не получилось сохранить настройки." });
        return null;
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const save = useCallback(async () => {
    const j = await call("PUT", {
      token,
      chatId,
      enabled: true,
      ...flags,
    });
    if (j) {
      setToken("");
      setMessage({ tone: "ok", text: "Сохранено. Нажмите «Отправить тест» — бот должен ответить в Telegram." });
    }
  }, [call, token, chatId, flags]);

  const test = useCallback(async () => {
    const j = await call("POST", { action: "test" }, "test");
    if (j?.ok) setMessage({ tone: "ok", text: "Тестовое сообщение ушло — проверьте Telegram." });
    else if (j) setMessage({ tone: "err", text: j.error ?? "Telegram не принял сообщение." });
  }, [call]);

  const toggleFlag = useCallback(
    async (key: "onStage" | "onHatch" | "onIllness", value: boolean) => {
      setFlags((prev) => ({ ...prev, [key]: value }));
      await call("PUT", { [key]: value }, key);
    },
    [call],
  );

  const disable = useCallback(async () => {
    const j = await call("PUT", { enabled: false }, "off");
    if (j) setMessage({ tone: "ok", text: "Уведомления выключены. Настройки бота сохранены." });
  }, [call]);

  const forget = useCallback(async () => {
    const j = await call("DELETE", undefined, "forget");
    if (j) {
      setToken("");
      setChatId("");
      setMessage({ tone: "ok", text: "Бот забыт: токен и chat id удалены из базы." });
    }
  }, [call]);

  return (
    <div className="rounded-2xl border border-tea-700/12 bg-white/75 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-[#37aee2] to-[#1e96c8] text-white">
          <Send size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[0.95rem] font-black text-tea-950">Уведомления в Telegram</p>
          <p className="mt-1 text-[0.76rem] font-semibold leading-relaxed text-tea-900/60">
            Бот пришлёт сообщение, когда гриб вылупился, вырос до новой стадии или заболел. Без OAuth и внешних сервисов
            — только токен бота и chat id.
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-lg px-2.5 py-1.5 text-[0.68rem] font-extrabold",
            status.enabled
              ? "bg-leaf/15 text-[#3f6b28]"
              : status.configured
                ? "bg-tea-950/[0.06] text-tea-800/60"
                : "bg-berry/10 text-berry",
          )}
        >
          {status.enabled ? "включено" : status.configured ? "выключено" : "не настроено"}
        </span>
      </div>

      {!authed && (
        <p className="mt-3 rounded-lg bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">
          Войдите в аккаунт, чтобы менять настройки бота — сейчас показан только статус.
        </p>
      )}

      {authed && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="tg-token">
                Токен бота{status.tokenMask ? ` (сохранён: ${status.tokenMask})` : ""}
              </label>
              <input
                id="tg-token"
                className="field-input font-mono text-[0.78rem]"
                placeholder="123456789:AAH…"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="tg-chat">
                chat id получателя
              </label>
              <input
                id="tg-chat"
                className="field-input font-mono text-[0.78rem]"
                placeholder="-1001234567890 или @мой_канал"
                value={chatId}
                onChange={(e) => setChatId(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {TOGGLES.map((t) => (
              <label
                key={t.key}
                className="flex cursor-pointer items-start gap-2 rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5"
              >
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-[#5d9a3a]"
                  checked={flags[t.key]}
                  onChange={(e) => void toggleFlag(t.key, e.target.checked)}
                  disabled={!status.configured || busy !== null}
                />
                <span>
                  <span className="block text-[0.78rem] font-extrabold text-tea-950">{t.label}</span>
                  <span className="block text-[0.68rem] font-semibold text-tea-800/55">{t.hint}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy !== null || (!token && !status.configured) || !chatId.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-tea-950 px-4 py-2.5 text-[0.8rem] font-extrabold text-cream-50 transition hover:bg-tea-800 active:scale-95 disabled:opacity-60"
            >
              {busy === "save" ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              Сохранить и включить
            </button>
            <button
              type="button"
              onClick={() => void test()}
              disabled={busy !== null || !status.configured}
              className="inline-flex items-center gap-2 rounded-xl border border-tea-700/20 bg-white px-4 py-2.5 text-[0.8rem] font-extrabold text-tea-800 transition hover:border-tea-400 active:scale-95 disabled:opacity-60"
            >
              {busy === "test" ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              Отправить тест
            </button>
            {status.enabled && (
              <button
                type="button"
                onClick={() => void disable()}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-xl border border-tea-700/20 bg-white px-4 py-2.5 text-[0.8rem] font-extrabold text-tea-800 transition hover:border-tea-400 active:scale-95 disabled:opacity-60"
              >
                Выключить
              </button>
            )}
            {status.configured && (
              <button
                type="button"
                onClick={() => void forget()}
                disabled={busy !== null}
                className="inline-flex items-center gap-2 rounded-xl border border-berry/30 bg-berry/[0.07] px-4 py-2.5 text-[0.8rem] font-extrabold text-berry transition hover:bg-berry hover:text-white active:scale-95 disabled:opacity-60"
              >
                {busy === "forget" ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                Забыть бота
              </button>
            )}
          </div>
        </>
      )}

      {message && (
        <p
          className={cn(
            "mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-[0.76rem] font-bold",
            message.tone === "ok" ? "bg-leaf/12 text-[#3f6b28]" : "bg-berry/10 text-berry",
          )}
        >
          {message.tone === "ok" ? (
            <Check size={14} className="mt-0.5 shrink-0" />
          ) : (
            <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          )}
          {message.text}
        </p>
      )}

      {status.lastError && (
        <p className="mt-2 rounded-lg bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">
          Последняя ошибка отправки: {status.lastError}
        </p>
      )}
      {status.lastSentAt && !status.lastError && (
        <p className="mt-2 text-[0.7rem] font-semibold text-tea-800/50">
          Последнее уведомление: {new Date(status.lastSentAt).toLocaleString("ru-RU")}
        </p>
      )}

      <details className="mt-3 rounded-xl border border-tea-700/12 bg-cream-50/70 p-3.5">
        <summary className="cursor-pointer text-[0.78rem] font-extrabold text-tea-950">
          Как получить токен и chat id — по шагам
        </summary>
        <ol className="mt-2.5 space-y-2 text-[0.76rem] font-semibold leading-relaxed text-tea-900/70">
          <li>
            <b>1.</b> В Telegram откройте <span className="font-mono">@BotFather</span> → отправьте{" "}
            <span className="font-mono">/newbot</span> → придумайте имя и адрес (должен заканчиваться на{" "}
            <span className="font-mono">bot</span>).
          </li>
          <li>
            <b>2.</b> BotFather пришлёт токен вида <span className="font-mono">123456789:AAH…</span> — вставьте его в
            поле «Токен бота».
          </li>
          <li>
            <b>3.</b> <b>Напишите своему боту любое сообщение</b> (или добавьте его в канал админом). Пока вы не
            написали первым, бот не имеет права вам писать.
          </li>
          <li>
            <b>4.</b> Узнайте chat id: в приложении напишите <span className="font-mono">@userinfobot</span> — он
            ответит числом. Для канала: добавьте бота админом и используйте <span className="font-mono">@канал</span>{" "}
            или id вида <span className="font-mono">-100…</span>.
          </li>
          <li>
            <b>5.</b> Вставьте chat id → «Сохранить и включить» → «Отправить тест». Если тест не пришёл, ошибка появится
            под кнопками.
          </li>
        </ol>
        <p className="mt-2 text-[0.7rem] font-semibold text-tea-800/50">
          Токен хранится в локальной базе, как остальные ключи интеграций, и наружу отдаётся только маской. Кому не
          нужен Telegram — просто не включайте карточку.
        </p>
      </details>
    </div>
  );
}
