"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, HeartHandshake, Loader2, Save, Sparkles, Trash2, UserRound, Volume2 } from "lucide-react";
import { cn } from "@/lib/game";
import { normalizeSpeechSettings, type SpeechSettings } from "@/lib/speech";

// ===========================================================================
// InteractivityCard — понятные настройки интерактива: кого гриб помнит и как
// он здоровается со зрителями.
//
// • Память о зрителях (pet_memory) копится сама: забота и донаты — плюс,
//   пранки — минус (см. lib/memory.ts).
// • Отсюда стример решает, здороваться ли с новичками, радоваться ли
//   возвращению, выделять ли главного любимца и как часто гриб болтает сам.
// • Те же поля лежат в SpeechSettings, поэтому настройки общие для пульта,
//   OBS-оверлея и ИИ-реплик.
// ===========================================================================

export type MemoryFriend = {
  actorName: string;
  kindness: number;
  harm: number;
  lastEventAt: string;
};

function SwitchRow({
  checked,
  onChange,
  title,
  hint,
  disabled,
  icon,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  hint?: string;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition",
        checked && !disabled ? "border-leaf/40 bg-leaf/[0.07]" : "border-tea-700/12 bg-cream-50/70",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 size-4 accent-[#5d9a3a]"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[0.8rem] font-extrabold text-tea-950">
          {icon}
          {title}
        </span>
        {hint && <span className="mt-0.5 block text-[0.7rem] font-semibold leading-snug text-tea-800/55">{hint}</span>}
      </span>
    </label>
  );
}

/** «7 забот» — чтобы счётчик читался по-человечески. */
function careWord(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "забота";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return "заботы";
  return "забот";
}

export default function InteractivityCard({
  initial,
  friends: initialFriends,
  totalTracked: initialTotal,
  authed,
  mushroomId,
  mushroomName,
}: {
  initial: SpeechSettings;
  friends: MemoryFriend[];
  totalTracked: number;
  authed: boolean;
  mushroomId: string | null;
  mushroomName: string;
}) {
  const [settings, setSettings] = useState<SpeechSettings>(() => normalizeSpeechSettings(initial));
  const [friends, setFriends] = useState<MemoryFriend[]>(initialFriends);
  const [total, setTotal] = useState(initialTotal);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const persist = useCallback(async (next: SpeechSettings) => {
    setBusy(true);
    try {
      const res = await fetch("/api/integrations/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speech: next }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      setNotice(null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось сохранить настройки интерактива");
    } finally {
      setBusy(false);
    }
  }, []);

  const update = useCallback(
    (patch: Partial<SpeechSettings>) => {
      setSettings((prev) => {
        const next = normalizeSpeechSettings({ ...prev, ...patch });
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => void persist(next), 450);
        return next;
      });
    },
    [persist],
  );

  const forgetAll = async () => {
    if (!mushroomId) return;
    setResetting(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/memory?mushroomId=${encodeURIComponent(mushroomId)}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Ошибка ${res.status}`);
      setFriends([]);
      setTotal(0);
      setNotice("Память о зрителях очищена. Гриб снова всех считает новичками.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось очистить память");
    } finally {
      setResetting(false);
    }
  };

  const top = friends[0];
  const memoryOff = !settings.memory;

  return (
    <div className="space-y-4">
      {/* ---------------------------- что это ---------------------------- */}
      <div className="flex items-start gap-3 rounded-2xl border border-leaf/25 bg-leaf/[0.06] p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-leaf/15 text-[#3f6b28]">
          <HeartHandshake size={19} />
        </span>
        <div className="min-w-0">
          <p className="font-display text-[0.95rem] font-black text-tea-950">Гриб узнаёт зрителей</p>
          <p className="mt-1 text-[0.78rem] font-semibold leading-relaxed text-tea-900/65">
            Каждая забота и донат запоминаются на имя зрителя. Новичок услышит «Привет, {`{ник}`}!», вернувшийся —
            «С возвращением!», а главный любимец — «Моя главная нянька снова на посту!». Нейросеть получает ту же память
            и говорит с каждым лично. Настройка действует в пульте, в OBS и в голосе.
          </p>
        </div>
      </div>

      {/* ---------------------------- переключатели ---------------------------- */}
      <div className="grid gap-2.5 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <SwitchRow
            icon={<UserRound size={14} className="text-tea-600" />}
            title="Помнить зрителей и здороваться лично"
            hint="Главный выключатель: без него гриб никого не узнаёт, а новые поступки не записываются в память."
            checked={settings.memory}
            onChange={(v) => update({ memory: v })}
          />
          <SwitchRow
            title="Приветствовать новичков"
            hint="«О, новое лицо! Привет, Аня!» — когда зритель впервые влияет на гриба."
            checked={settings.greetNew}
            disabled={memoryOff}
            onChange={(v) => update({ greetNew: v })}
          />
          <SwitchRow
            title="Радоваться возвращению"
            hint="«С возвращением, Аня! Я тебя помнил» — если зрителя не было дольше паузы ниже."
            checked={settings.greetReturning}
            disabled={memoryOff}
            onChange={(v) => update({ greetReturning: v })}
          />
        </div>
        <div className="flex flex-col gap-2">
          <SwitchRow
            icon={<Sparkles size={14} className="text-tea-600" />}
            title="Выделять главного любимца"
            hint="Топ-1 по заботам (от 3 забот и без перевеса вреда) получает особое приветствие."
            checked={settings.greetTopFriend}
            disabled={memoryOff}
            onChange={(v) => update({ greetTopFriend: v })}
          />
          <SwitchRow
            icon={<Volume2 size={14} className="text-tea-600" />}
            title="Болтать самому в эфире"
            hint="Гриб говорит мысли вслух и в пузыре — с интервалом ниже. Можно выключить совсем."
            checked={settings.chatter}
            onChange={(v) => update({ chatter: v })}
          />
          <div className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5">
            <div className="flex items-center justify-between text-[0.74rem] font-extrabold text-tea-900">
              <span className="flex items-center gap-1.5">
                <Clock size={14} className="text-tea-600" />
                {settings.chatter ? "Болтать раз в" : "Болтовня выключена — интервал"}
              </span>
              <span className="font-mono text-[0.74rem] text-tea-800/70">{settings.chatterSeconds} с</span>
            </div>
            <input
              type="range"
              min={30}
              max={300}
              step={15}
              value={settings.chatterSeconds}
              onChange={(e) => update({ chatterSeconds: Number(e.target.value) })}
              className="mt-1.5 w-full accent-tea-600"
              aria-label="Интервал самостоятельной болтовни, секунд"
            />
            <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">От 30 секунд до 5 минут. Первая реплика — через полминуты.</p>
          </div>
        </div>
      </div>

      {/* ---------------------------- пауза «вернувшегося» ---------------------------- */}
      <div
        className={cn(
          "rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5 transition",
          (memoryOff || !settings.greetReturning) && "opacity-50",
        )}
      >
        <div className="flex items-center justify-between text-[0.74rem] font-extrabold text-tea-900">
          <span>Считать вернувшимся после паузы</span>
          <span className="font-mono text-[0.74rem] text-tea-800/70">
            {settings.returningHours} {settings.returningHours === 1 ? "час" : settings.returningHours < 5 ? "часа" : "часов"}
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={48}
          step={1}
          value={settings.returningHours}
          disabled={memoryOff || !settings.greetReturning}
          onChange={(e) => update({ returningHours: Number(e.target.value) })}
          className="mt-1.5 w-full accent-tea-600 disabled:opacity-40"
          aria-label="Пауза, после которой зритель считается вернувшимся, часов"
        />
        <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">
          Если зритель не влиял на гриба дольше этого времени, следующее действие он встретит как возвращение.
        </p>
      </div>

      {/* ---------------------------- кого помнит гриб ---------------------------- */}
      <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-display text-[0.92rem] font-black text-tea-950">Кого помнит «{mushroomName}»</p>
          <span className="rounded-full bg-tea-950/[0.06] px-2.5 py-1 text-[0.66rem] font-extrabold text-tea-800/70">
            в памяти: {total}
          </span>
          {top && (
            <span className="rounded-full bg-[#d8a53b]/15 px-2.5 py-1 text-[0.66rem] font-extrabold text-[#8a6208]">
              ★ главный любимец: {top.actorName} · {top.kindness} {careWord(top.kindness)}
            </span>
          )}
        </div>
        {friends.length === 0 ? (
          <p className="mt-3 rounded-xl border border-dashed border-tea-700/20 px-3 py-4 text-center text-[0.76rem] font-bold text-tea-800/50">
            Пока никто не заботился о грибе. Первый донат или награда за баллы — и имя появится здесь.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-1.5">
            {friends.map((f, i) => (
              <li key={f.actorName} className="flex items-center gap-2 rounded-xl bg-cream-50/80 px-3 py-2 ring-1 ring-tea-700/10">
                <span
                  className={cn(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.66rem] font-black",
                    i === 0 ? "bg-[#d8a53b] text-white" : "bg-tea-700/12 text-tea-800",
                  )}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.8rem] font-extrabold text-tea-950">{f.actorName}</span>
                {f.harm > 0 && <span className="shrink-0 text-[0.66rem] font-bold text-berry">пакостей: {f.harm}</span>}
                <span className="shrink-0 rounded-full bg-leaf/12 px-2 py-0.5 text-[0.66rem] font-extrabold text-[#3f6b28]">
                  {f.kindness} {careWord(f.kindness)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href="/stats"
            className="inline-flex items-center gap-1.5 rounded-xl border border-tea-700/15 bg-cream-50 px-3 py-2 text-[0.72rem] font-extrabold text-tea-800 transition hover:border-tea-400"
          >
            Вся память и топ нянек в статистике →
          </a>
          {authed && total > 0 && (
            <button
              type="button"
              onClick={() => void forgetAll()}
              disabled={resetting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-berry/25 bg-berry/[0.06] px-3 py-2 text-[0.72rem] font-extrabold text-berry transition hover:bg-berry/10 disabled:opacity-50"
            >
              {resetting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Забыть всех
            </button>
          )}
        </div>
        {!authed && (
          <p className="mt-2 text-[0.68rem] font-semibold text-tea-800/50">
            Очистить память может только вошедший в аккаунт стример.
          </p>
        )}
      </div>

      {/* ---------------------------- статус сохранения ---------------------------- */}
      <div className="flex flex-wrap items-center gap-2 text-[0.72rem] font-bold">
        {busy ? (
          <span className="inline-flex items-center gap-1.5 text-tea-800/60">
            <Loader2 size={13} className="animate-spin" /> Сохраняем…
          </span>
        ) : saved ? (
          <span className="inline-flex items-center gap-1.5 text-[#3f6b28]">
            <Save size={13} /> Сохранено — уже действует в пульте и OBS
          </span>
        ) : (
          <span className="text-tea-800/50">Изменения сохраняются автоматически.</span>
        )}
        {notice && <span className="text-tea-800/75">{notice}</span>}
      </div>
    </div>
  );
}
