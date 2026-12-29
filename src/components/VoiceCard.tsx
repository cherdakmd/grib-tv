"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  HardDrive,
  Info,
  Link2,
  Loader2,
  MessageCircle,
  Mic,
  Monitor,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/game";
import {
  DEFAULT_SPEECH,
  MAX_PROFILES,
  SPEECH_EVENTS,
  VOICE_CHARACTERS,
  normalizeSpeechSettings,
  signaturePhrase,
  speechForEvent,
  type SpeechSettings,
  type VoiceProfile,
} from "@/lib/speech";
import { useSpeech } from "@/lib/use-speech";
import { AI_PROVIDERS, aiEndpoint, aiProviderInfo, type AiProvider, type AiSettings } from "@/lib/ai";
import { desktopBridge } from "@/lib/desktop";
import {
  parseVoice,
  piperVoiceString,
  SYSTEM_VOICE,
  isRussianVoice,
  voiceLabelOf,
  type PiperPreset,
  type PiperVoiceInfo,
} from "@/lib/voice/catalog";

// ===========================================================================
// VoiceCard — «Голос гриба» на нейросетевых голосах Piper.
//
// • Нейросетевой голос (Piper) — модель ONNX считает наш сервер: разборчиво,
//   живо и без интернета во время эфира. Голоса ставятся из каталога (одна
//   кнопка) или из файла `.onnx` + `.onnx.json`.
// • Системный голос (Web Speech API) — как было, если в ОС есть русский голос.
// Дальше — свои реплики на события, свои болталки и профили голоса.
// ===========================================================================

const SAMPLES: Array<{ id: string; label: string; text: string }> = [
  { id: "hello", label: "Знакомство", text: "Привет, я чайный гриб. Брожу тут потихоньку." },
  {
    id: "donate",
    label: "Донат",
    text:
      speechForEvent({ effectCode: "big_feed", actorName: "Аня", amount: 500, source: "donation_alerts" }) ??
      "Спасибо за донат!",
  },
  { id: "mood", label: "Настроение", text: "Брожение — это и есть жизнь." },
];

/**
 * Пробы «как в эфире»: те же тела запроса, что присылают пульт и оверлей, и та же
 * дорога — сервер → провайдер → очистка → озвучка. Так реплику слышно, не
 * дожидаясь доната.
 */
const AI_TESTS: Array<{ id: string; label: string; body: Record<string, unknown> }> = [
  {
    id: "donation",
    label: "Донат 500 ₽",
    body: {
      kind: "event",
      code: "donation_boost",
      label: "Донат",
      name: "Аня",
      amount: 500,
      money: "500 ₽",
      fallback: "Спасибо за донат!",
    },
  },
  {
    id: "tea",
    label: "Подлили чая",
    body: { kind: "event", code: "feed_tea", label: "Подлили чая", name: "Аня", fallback: "Спасибо за чай!" },
  },
  {
    id: "heal",
    label: "Полечили",
    body: { kind: "event", code: "heal", label: "Полечили", name: "Аня", fallback: "Спасибо, полегчало!" },
  },
  {
    id: "chatter",
    label: "Болтовня",
    body: { kind: "chatter", mood: "calm", fallback: "Брожение — это и есть жизнь." },
  },
];

type TabId = "quick" | "voices" | "phrases" | "ai" | "profiles";

type CatalogSource = {
  id: string;
  label: string;
  kind: "onnx" | "zip";
  url: string;
  onnx: string;
  json: string;
};

type CatalogPreset = PiperPreset & {
  urls: { onnx: string; json: string };
  mirrors: Array<{ base: string; onnx: string; json: string }>;
  sources?: CatalogSource[];
  installed: boolean;
};

type CatalogState = {
  installed: PiperVoiceInfo[];
  presets: CatalogPreset[];
  groups: string[];
};

const EMPTY_CATALOG: CatalogState = { installed: [], presets: [], groups: [] };

/** Задача установки на сервере: прогресс приходит опросом. */
type InstallJob = {
  jobId: string;
  voiceId: string;
  state: "downloading" | "installing" | "done" | "error";
  label: string;
  step: string;
  source: string;
  received: number;
  total: number;
  error?: string;
  hint?: string;
  links: { onnx: string; json: string };
  sources?: Array<{
    id: string;
    label: string;
    kind: "onnx" | "zip";
    url: string;
    state: "waiting" | "checking" | "ready" | "downloading" | "ok" | "failed";
    ms?: number;
    error?: string;
  }>;
  voice?: { id: string; label: string };
};

/** Проверка источников без скачивания (кнопка «Проверить источники»). */
type ProbeRow = { id: string; label: string; kind: "onnx" | "zip"; url: string; ok: boolean; ms: number; error?: string };

function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

/** Переключатель для вкладки «Просто»: крупно, с пояснением по-человечески. */
function QuickSwitch({
  checked,
  onChange,
  title,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  title: string;
  hint: string;
  disabled?: boolean;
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
        <span className="block text-[0.8rem] font-extrabold text-tea-950">{title}</span>
        <span className="mt-0.5 block text-[0.7rem] font-semibold leading-snug text-tea-800/55">{hint}</span>
      </span>
    </label>
  );
}

export default function VoiceCard({ initial = DEFAULT_SPEECH, replica }: { initial?: SpeechSettings; replica?: string }) {
  const [settings, setSettings] = useState<SpeechSettings>(() => normalizeSpeechSettings(initial));
  const { voices, supported, speak, notice: voiceNotice } = useSpeech({ ...settings, enabled: true }, 400);
  // По умолчанию — понятная вкладка «Просто»: три шага вместо технических списков.
  const [tab, setTab] = useState<TabId>("quick");
  const [catalog, setCatalog] = useState<CatalogState>(EMPTY_CATALOG);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** Результат кнопки «Проверить» на вкладке ИИ-реплик. */
  const [aiTest, setAiTest] = useState<{ text: string; source: string; error?: string; ms?: number } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  /** Что спрашивали последним — чтобы «Ещё вариант» повторил ту же пробу. */
  const [aiLast, setAiLast] = useState<Record<string, unknown> | null>(null);
  const [profileName, setProfileName] = useState("");
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [job, setJob] = useState<InstallJob | null>(null);
  const [installUrl, setInstallUrl] = useState("");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ Русские: true });
  const [copied, setCopied] = useState<string | null>(null);
  const [probes, setProbes] = useState<{ preset: string; rows: ProbeRow[]; busy: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [systemOpen, setSystemOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  const parsed = parseVoice(settings.voice);
  const engine = parsed.engine;
  const installed = catalog.installed;
  const activeLabel = useMemo(() => voiceLabelOf(settings.voice, installed), [settings.voice, installed]);
  const selectedMissing = engine === "piper" && parsed.id !== "" && !installed.some((v) => v.id === parsed.id);
  // Какой голос реально заговорит: выбранный, иначе русский по умолчанию.
  const activeVoice =
    engine !== "piper"
      ? null
      : (installed.find((v) => v.id === parsed.id) ??
        installed.find((v) => String(v.lang || "").toLowerCase().startsWith("ru")) ??
        installed[0] ??
        null);
  const foreignVoice = Boolean(activeVoice) && !isRussianVoice(activeVoice);
  const noPiperVoice = engine === "piper" && installed.length === 0;

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch("/api/voice/catalog", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (Array.isArray(body.installed)) {
        setCatalog({
          installed: body.installed as PiperVoiceInfo[],
          presets: Array.isArray(body.presets) ? (body.presets as CatalogPreset[]) : [],
          groups: Array.isArray(body.groups) ? (body.groups as string[]) : [],
        });
      }
    } catch {
      /* офлайн — работаем с тем, что есть */
    }
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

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
      setNotice(e instanceof Error ? e.message : "Не удалось сохранить голос");
    } finally {
      setBusy(false);
    }
  }, []);

  // Стабильная ссылка: на неё завязан опрос прогресса установки.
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

  // Плеер создаём один раз в эффекте: так его видно и в уборке, и в обработчике.
  useEffect(() => {
    const el = new Audio();
    audio.current = el;
    return () => {
      el.pause();
      el.removeAttribute("src");
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  /** Проиграть образец нейросетевого голоса (в том числе не выбранного сейчас). */
  const playWav = useCallback(
    async (voice: string, text: string, rateOverride?: number) => {
      setPreviewing(voice);
      try {
        const res = await fetch("/api/voice/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, voice, rate: rateOverride ?? settings.rate }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Ошибка ${res.status}`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const player = audio.current;
        if (!player) {
          URL.revokeObjectURL(url);
          return;
        }
        player.src = url;
        player.volume = Math.min(1, Math.max(0, settings.volume / 100));
        player.onended = () => URL.revokeObjectURL(url);
        await player.play();
      } catch (e) {
        setNotice(e instanceof Error ? e.message : "Не удалось проиграть образец");
      } finally {
        setPreviewing(null);
      }
    },
    [settings.rate, settings.volume],
  );

  /** Системный голос слушаем напрямую браузером — он не наш. */
  const previewSystem = (name: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setNotice("Браузер не умеет системный синтез — ставьте нейросетевой голос.");
      return;
    }
    const utter = new SpeechSynthesisUtterance("Привет, я чайный гриб. Так я звучу.");
    const found = window.speechSynthesis.getVoices().find((v) => v.name === name);
    if (found) {
      utter.voice = found;
      utter.lang = found.lang;
    }
    utter.volume = Math.min(1, settings.volume / 100);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  };

  const say = (text: string) => {
    if (!settings.enabled) {
      setNotice("Сначала включите голос — иначе он молчит.");
      return;
    }
    speak(text);
  };

  /** Скачивание голоса из каталога: сервер качает в фоне, мы опрашиваем прогресс. */
  const startPreset = async (preset: CatalogPreset) => {
    setNotice(`Начинаем скачивание «${preset.label}» (${preset.sizeMb} МБ)…`);
    try {
      const res = await fetch("/api/voice/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset: preset.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Ошибка ${res.status}`);
      if (body.job) setJob(body.job as InstallJob);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось начать скачивание");
    }
  };

  /** Установка по прямой ссылке на .onnx (конфиг качается рядом). */
  const startUrl = async () => {
    const url = installUrl.trim();
    if (!url) return;
    try {
      const res = await fetch("/api/voice/install", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Ошибка ${res.status}`);
      if (body.job) setJob(body.job as InstallJob);
      setInstallUrl("");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось начать скачивание");
    }
  };

  /**
   * Ссылку на модель открываем системным браузером: внутри Electron обычный
   * `target="_blank"` рискует остаться пустым окном, а качать надо снаружи.
   */
  const openLink = async (url: string) => {
    if (!url) return;
    const bridge = desktopBridge();
    if (bridge) {
      await bridge.openExternal(url).catch(() => undefined);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  /** Проверить, какие источники вообще отвечают — без скачивания модели. */
  const probeSources = async (presetId: string) => {
    setProbes({ preset: presetId, rows: [], busy: true });
    try {
      const res = await fetch(`/api/voice/install?probe=${encodeURIComponent(presetId)}`, { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Ошибка ${res.status}`);
      const rows = Array.isArray(body.sources) ? (body.sources as ProbeRow[]) : [];
      setProbes({ preset: presetId, rows, busy: false });
      const alive = rows.filter((row) => row.ok).length;
      setNotice(
        alive > 0
          ? `Доступно источников: ${alive} из ${rows.length}. Можно скачивать.`
          : "Ни один источник не ответил — похоже, провайдер блокирует доступ. Нужен VPN/прокси или файл модели с другого компьютера.",
      );
    } catch (e) {
      setProbes({ preset: presetId, rows: [], busy: false });
      setNotice(e instanceof Error ? e.message : "Не удалось проверить источники");
    }
  };

  // Опрос задачи: пока качается — раз в секунду, дальше останавливаемся.
  useEffect(() => {
    if (!job || job.state === "done" || job.state === "error") return;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/voice/install?job=${encodeURIComponent(job.jobId)}`, { cache: "no-store" });
          const body = await res.json().catch(() => ({}));
          if (body.job) {
            const next = body.job as InstallJob;
            setJob(next);
            if (next.state === "done") {
              setNotice(`Голос «${next.voice?.label ?? next.label}» установлен и выбран.`);
              if (next.voice?.id) update({ voice: piperVoiceString(next.voice.id) });
              void refreshCatalog();
            }
          } else if (body.error) {
            setJob({ ...job, state: "error", error: body.error, hint: body.hint });
          }
        } catch {
          /* сеть моргнула — попробуем на следующем тике */
        }
      })();
    }, 800);
    return () => clearTimeout(timer);
  }, [job, refreshCatalog, update]);

  /** Ссылка на файл модели — на случай, если качать надо браузером. */
  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      setNotice("Ссылка скопирована. Можно скачать браузером и поставить «Из файла».");
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setNotice(url);
    }
  };

  /** Установка из файлов: нужны и модель, и конфиг. */
  const installFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    const onnx = list.find((f) => f.name.toLowerCase().endsWith(".onnx"));
    const json = list.find((f) => f.name.toLowerCase().endsWith(".json"));
    if (!onnx || !json) {
      setNotice("Нужны два файла: `.onnx` (модель) и `.onnx.json` (конфиг голоса). Выберите оба сразу.");
      return;
    }
    setNotice("Устанавливаем голос из файла…");
    try {
      const form = new FormData();
      form.append("onnx", onnx);
      form.append("json", json);
      const res = await fetch("/api/voice/install", { method: "POST", body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Ошибка ${res.status}`);
      setNotice(`Голос «${body.voice?.label ?? onnx.name}» установлен и выбран.`);
      if (body.voice?.id) update({ voice: piperVoiceString(body.voice.id) });
      await refreshCatalog();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось установить голос");
    }
  };

  const deleteVoice = async (id: string, label: string) => {
    setDeleting(id);
    try {
      const res = await fetch(`/api/voice/install?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Ошибка ${res.status}`);
      setNotice(`Голос «${label}» удалён.`);
      if (parseVoice(settings.voice).id === id) update({ voice: "" });
      await refreshCatalog();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Не удалось удалить голос");
    } finally {
      setDeleting(null);
    }
  };

  const setPhrase = (code: string, value: string) => {
    const phrases = { ...settings.phrases };
    if (value.trim()) phrases[code] = value;
    else delete phrases[code];
    update({ phrases });
  };

  const saveProfile = () => {
    const label = (profileName || "").trim() || `Голос ${settings.profiles.length + 1}`;
    if (settings.profiles.length >= MAX_PROFILES) {
      setNotice(`Больше ${MAX_PROFILES} голосов не сохраню — удалите лишний.`);
      return;
    }
    const profile: VoiceProfile = {
      id: `voice-${settings.profiles.length + 1}-${label.length}`,
      label: label.slice(0, 40),
      voice: settings.voice,
      rate: settings.rate,
      pitch: settings.pitch,
    };
    update({ profiles: [...settings.profiles, profile] });
    setProfileName("");
    setNotice(`Голос «${profile.label}» сохранён.`);
  };

  // --- ИИ-реплики ----------------------------------------------------------
  const setAi = (patch: Partial<AiSettings>) => update({ ai: { ...settings.ai, ...patch } });

  /**
   * Живая проба: спрашиваем модель как в эфире и сразу озвучиваем ответ тем же
   * голосом. Пульт на эфире при этом не задет — это отдельный запрос.
   */
  const tryAiLine = async (preset: { body: Record<string, unknown> }) => {
    setAiBusy(true);
    setAiTest(null);
    setAiLast(preset.body);
    try {
      // Сначала сохраняем: сервер читает настройки из базы, а не из формы.
      await persist(settings);
      const res = await fetch("/api/ai/line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preset.body),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiTest({ text: "", source: "error", error: body.error || `Ошибка ${res.status}` });
        return;
      }
      const text = String(body.text ?? "");
      setAiTest({
        text,
        source: String(body.source ?? ""),
        error: typeof body.error === "string" ? body.error : undefined,
        ms: Number(body.ms ?? 0),
      });
      if (text) say(text);
    } catch (e) {
      setAiTest({ text: "", source: "error", error: e instanceof Error ? e.message : "нет связи" });
    } finally {
      setAiBusy(false);
    }
  };

  /** Пробная реплика: тот же путь, что и в эфире, — сервер, провайдер, таймаут. */
  const testAi = async () => {
    setAiBusy(true);
    setAiTest(null);
    try {
      // Сначала сохраняем: сервер читает настройки из базы, а не из формы.
      await persist(settings);
      const res = await fetch("/api/ai/line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "event",
          code: "donation_boost",
          label: "Донат",
          name: "Аня",
          amount: 500,
          fallback: "Спасибо за донат!",
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAiTest({ text: "", source: "error", error: body.error || `Ошибка ${res.status}` });
        return;
      }
      setAiTest({
        text: String(body.text ?? ""),
        source: String(body.source ?? ""),
        error: typeof body.error === "string" ? body.error : undefined,
        ms: Number(body.ms ?? 0),
      });
    } catch (e) {
      setAiTest({ text: "", source: "error", error: e instanceof Error ? e.message : "нет связи" });
    } finally {
      setAiBusy(false);
    }
  };

  /** Забыть ключ: пустое поле сервер трактует как «оставь прежний», поэтому явно. */
  const forgetAiKey = async () => {
    const next = normalizeSpeechSettings({ ...settings, ai: { ...settings.ai, key: "" } });
    setSettings(next);
    try {
      await fetch("/api/integrations/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speech: { ...next, ai: { ...next.ai, key: "", clearKey: true } } }),
      });
      setAiTest(null);
      setNotice("Ключ ИИ стёрт — модель больше не спросим.");
    } catch {
      setNotice("Не получилось стереть ключ — проверьте связь с сервером.");
    }
  };

  // Строки «источников»: либо живая задача, либо отдельная проба доступности.
  const sourceRows: Array<{
    id: string;
    label: string;
    kind: "onnx" | "zip";
    state: string;
    ms?: number;
    error?: string;
  }> = probes
    ? probes.rows.map((row) => ({ id: row.id, label: row.label, kind: row.kind, state: row.ok ? "ok" : "failed", ms: row.ms, error: row.error }))
    : (job?.sources ?? []).map((src) => ({
        id: src.id,
        label: src.label,
        kind: src.kind,
        state: src.state,
        ms: src.ms,
        error: src.error,
      }));
  const aliveSources = sourceRows.filter((row) => row.state === "ok" || row.state === "ready").length;

  const phraseCodes = Object.keys(settings.phrases ?? {});
  const systemVoices = voices.filter((v) => v.lang?.toLowerCase().startsWith("ru") || voices.length < 12);

  return (
    <section className="grib-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-[#7b3ff2] to-[#3ef2ff] text-white">
            <Mic size={20} />
          </span>
          <div>
            <p className="font-display text-[1rem] font-black text-tea-950">Голос гриба</p>
            <p className="mt-1 max-w-xl text-[0.8rem] font-semibold leading-relaxed text-tea-900/60">
              Нейросетевые голоса Piper: ставятся в один клик или из файла, считаются на этом компьютере — без
              интернета во время эфира. Сейчас: <b>{activeLabel}</b>.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => update({ enabled: !settings.enabled })}
          aria-pressed={settings.enabled}
          className={cn(
            "inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[0.78rem] font-extrabold transition",
            settings.enabled ? "bg-tea-700 text-cream-50 hover:bg-tea-600" : "bg-tea-950/[0.07] text-tea-800/70 hover:bg-tea-950/10",
          )}
        >
          <Volume2 size={15} /> {settings.enabled ? "Голос включён" : "Включить голос"}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {[
          { id: "quick" as const, label: "Просто" },
          { id: "voices" as const, label: "Голоса" },
          { id: "phrases" as const, label: "Свои реплики" },
          { id: "ai" as const, label: "ИИ-реплики" },
          { id: "profiles" as const, label: "Профили голоса" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-pressed={tab === t.id}
            className={cn(
              "rounded-full px-3 py-1.5 text-[0.74rem] font-extrabold transition",
              tab === t.id ? "bg-tea-700 text-cream-50" : "bg-tea-950/[0.06] text-tea-800/70 hover:bg-tea-950/10",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ------------------------------ ПРОСТО ------------------------------ */}
      {tab === "quick" && (
        <div className="mt-4 space-y-4">
          {/* 1. Кто говорит */}
          <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-4">
            <p className="flex items-center gap-2 font-display text-[0.95rem] font-black text-tea-950">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-tea-700 text-[0.7rem] font-black text-cream-50">
                1
              </span>
              Кто говорит
            </p>
            <p className="mt-1 text-[0.76rem] font-semibold leading-snug text-tea-900/55">
              Выберите голос и нажмите «Послушать» — гриб произнесёт пробную фразу. Нейросетевые голоса Piper звучат
              живее всего и работают без интернета.
            </p>
            {noPiperVoice ? (
              <div className="mt-2 rounded-xl border border-amber-500/30 bg-amber-400/10 px-3 py-2.5 text-[0.76rem] font-bold text-[#8a6208]">
                Нейросетевой голос ещё не установлен — гриб будет говорить системным голосом браузера (если в системе есть
                русский).{" "}
                <button
                  type="button"
                  onClick={() => setTab("voices")}
                  className="font-extrabold underline underline-offset-2"
                >
                  Открыть «Голоса» и установить Piper →
                </button>
              </div>
            ) : null}
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-[14rem] flex-1">
                <span className="field-label">Голос</span>
                <select
                  className="field-input"
                  value={engine === "piper" ? (activeVoice ? piperVoiceString(activeVoice.id) : "") : (settings.voice || SYSTEM_VOICE)}
                  onChange={(e) => update({ voice: e.target.value })}
                  aria-label="Голос гриба"
                >
                  <option value="">Русский голос Piper по умолчанию</option>
                  {installed.length > 0 && (
                    <optgroup label="Нейросетевые голоса (Piper)">
                      {installed.map((v) => (
                        <option key={v.id} value={piperVoiceString(v.id)}>
                          {v.label}
                          {isRussianVoice(v) ? " · RU" : ` · ${v.lang || "—"}`}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Системные голоса (Web Speech)">
                    <option value={SYSTEM_VOICE}>Русский системный голос</option>
                    {voices.map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <button
                type="button"
                onClick={() => {
                  const text = "Привет! Я твой чайный гриб. Так я буду говорить в эфире.";
                  if (engine === "piper") void playWav(activeVoice ? piperVoiceString(activeVoice.id) : "", text);
                  else previewSystem(settings.voice === SYSTEM_VOICE ? "" : settings.voice);
                }}
                className="inline-flex h-[46px] items-center gap-2 rounded-xl bg-tea-700 px-4 text-[0.8rem] font-extrabold text-cream-50 transition hover:bg-tea-600 active:scale-95"
              >
                {previewing ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Послушать
              </button>
            </div>
            <p className="mt-1.5 text-[0.7rem] font-semibold text-tea-800/55">
              Сейчас выбран: <b className="text-tea-950">{activeLabel}</b>. Установка голосов и загрузка своих файлов —
              во вкладке «Голоса».
            </p>

            {/* ------------------------- образы голоса ------------------------- */}
            <div className="mt-3">
              <p className="field-label">Или готовый образ голоса — один клик</p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {VOICE_CHARACTERS.map((c) => {
                  // Первый установленный голос из списка предпочтений образа.
                  const preferred = c.voiceIds.find((id) => installed.some((v) => v.id === id));
                  const active =
                    Math.abs(settings.rate - c.rate) < 0.011 &&
                    Math.abs(settings.pitch - c.pitch) < 0.011 &&
                    (!preferred || (engine === "piper" && activeVoice?.id === preferred));
                  const apply = () => {
                    const patch: Partial<SpeechSettings> = { rate: c.rate, pitch: c.pitch };
                    if (preferred) patch.voice = piperVoiceString(preferred);
                    update(patch);
                    const sample = "Привет! Я твой чайный гриб. Так я буду говорить в эфире.";
                    if (preferred) void playWav(piperVoiceString(preferred), sample, c.rate);
                    else if (engine === "piper" && activeVoice) void playWav(piperVoiceString(activeVoice.id), sample, c.rate);
                    else previewSystem(settings.voice === SYSTEM_VOICE ? "" : settings.voice);
                  };
                  const voiceName = preferred ? installed.find((v) => v.id === preferred)?.label ?? preferred : null;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={apply}
                      aria-pressed={active}
                      title={c.hint}
                      className={cn(
                        "rounded-xl border p-2.5 text-left transition active:scale-[0.98]",
                        active
                          ? "border-tea-600 bg-tea-600 text-white shadow-[0_16px_36px_-20px_rgba(151,83,22,0.9)]"
                          : "border-tea-700/12 bg-cream-50/70 hover:border-tea-400",
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-[0.8rem] font-extrabold">
                        <span aria-hidden>{c.emoji}</span>
                        {c.label}
                        {active && <Check size={12} className="ml-auto" />}
                      </span>
                      <span
                        className={cn(
                          "mt-0.5 block text-[0.66rem] font-semibold leading-snug",
                          active ? "text-white/85" : "text-tea-900/55",
                        )}
                      >
                        {c.hint}
                      </span>
                      <span
                        className={cn(
                          "mt-1 block text-[0.62rem] font-bold",
                          active ? "text-white/75" : "text-tea-800/45",
                        )}
                      >
                        {voiceName ? `Голос: ${voiceName} · ${Math.round(c.rate * 100)}%` : "Голос: любой установленный"}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[0.68rem] font-semibold text-tea-800/50">
                Образ выбирает подходящий голос Piper (если он установлен), скорость речи и тон. У системного голоса
                слышны все три параметра; у Piper образ меняет сам голос и темп, а тон остаётся для системного голоса.
                Нажмите на карточку — гриб сразу представится выбранным голосом.
              </p>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {[
                {
                  label: "Громкость",
                  value: settings.volume,
                  min: 0,
                  max: 100,
                  step: 5,
                  hint: "Тише — если голос перебивает игру",
                  apply: (v: number) => update({ volume: v }),
                },
                {
                  label: "Скорость речи",
                  value: Math.round(settings.rate * 100),
                  min: 60,
                  max: 160,
                  step: 5,
                  hint: "100% — обычный темп",
                  apply: (v: number) => update({ rate: v / 100 }),
                },
                {
                  label: "Тон",
                  value: Math.round(settings.pitch * 100),
                  min: 60,
                  max: 160,
                  step: 5,
                  hint: "Ниже — солидный гриб, выше — писклявый",
                  apply: (v: number) => update({ pitch: v / 100 }),
                },
              ].map((s) => (
                <label key={s.label} className="block rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5">
                  <span className="flex items-center justify-between text-[0.72rem] font-extrabold uppercase tracking-wide text-tea-800/70">
                    {s.label}
                    <span className="font-mono">{s.value}%</span>
                  </span>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={s.value}
                    onChange={(e) => s.apply(Number(e.target.value))}
                    className="mt-1.5 w-full accent-tea-600"
                    aria-label={s.label}
                  />
                  <span className="mt-0.5 block text-[0.66rem] font-semibold text-tea-800/50">{s.hint}</span>
                </label>
              ))}
            </div>
            <p className="mt-2 text-[0.68rem] font-semibold text-tea-800/50">
              Тон и скорость точнее всего слышны на нейросетевом голосе Piper; системный голос тоже учитывает их, если
              браузер это поддерживает.
            </p>
          </div>

          {/* 2. Когда говорит */}
          <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-4">
            <p className="flex items-center gap-2 font-display text-[0.95rem] font-black text-tea-950">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-tea-700 text-[0.7rem] font-black text-cream-50">
                2
              </span>
              Когда говорит
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <QuickSwitch
                checked={settings.events}
                onChange={(v) => update({ events: v })}
                title="Озвучивать события"
                hint="Донаты, награды за баллы и уход: короткая фраза на каждое событие — и в пульте, и в OBS."
              />
              <QuickSwitch
                checked={settings.chatter}
                onChange={(v) => update({ chatter: v })}
                title="Болтать самому"
                hint="Гриб говорит мысли вслух в пузыре и голосом, даже когда зрители молчат."
              />
              <div className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5 sm:col-span-2">
                <div className="flex items-center justify-between text-[0.74rem] font-extrabold text-tea-900">
                  <span>{settings.chatter ? "Болтать раз в" : "Болтовня выключена — интервал"}</span>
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
                <p className="mt-1 text-[0.68rem] font-semibold text-tea-800/55">
                  От 30 секунд до 5 минут. Чем реже — тем меньше шума в эфире.
                </p>
              </div>
              <QuickSwitch
                checked={Boolean(settings.ai?.enabled)}
                onChange={(v) => update({ ai: { ...settings.ai, enabled: v } })}
                title="ИИ-реплики"
                hint="Фразу придумывает нейросеть под событие и характер гриба. Выключено — говорят встроенные и свои фразы."
              />
              <div className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5">
                <p className="text-[0.74rem] font-extrabold text-tea-900">
                  Нейросеть:{" "}
                  <span className="text-tea-700">{aiProviderInfo(settings.ai.provider).label}</span>
                  {settings.ai?.enabled && settings.ai?.model ? (
                    <span className="ml-1 font-mono text-[0.68rem] text-tea-800/60">{settings.ai.model}</span>
                  ) : null}
                </p>
                <p className="mt-1 text-[0.68rem] font-semibold leading-snug text-tea-800/55">
                  {settings.ai?.enabled
                    ? "Модель подключена. Пробы реплик и выбор провайдера — во вкладке «ИИ-реплики»."
                    : "Чтобы включить, выберите провайдера и вставьте ключ во вкладке «ИИ-реплики» (Ollama — бесплатно и локально)."}
                </p>
                <button
                  type="button"
                  onClick={() => setTab("ai")}
                  className="mt-1.5 text-[0.72rem] font-extrabold text-tea-700 underline decoration-tea-400/60 underline-offset-2 hover:text-tea-600"
                >
                  Открыть «ИИ-реплики» →
                </button>
              </div>
            </div>
          </div>

          {/* 3. Кого узнаёт */}
          <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-4">
            <p className="flex items-center gap-2 font-display text-[0.95rem] font-black text-tea-950">
              <span className="grid h-6 w-6 place-items-center rounded-full bg-tea-700 text-[0.7rem] font-black text-cream-50">
                3
              </span>
              Кого узнаёт
            </p>
            <p className="mt-1 text-[0.76rem] font-semibold leading-snug text-tea-900/55">
              Гриб помнит, кто о нём заботится, и здоровается лично: «Привет, Аня!», «С возвращением!», а главному
              любимцу — «Моя главная нянька снова на посту!». Те же настройки и витрина зрителей — в «Настройки →
              Интерактив и память».
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <QuickSwitch
                checked={settings.memory}
                onChange={(v) => update({ memory: v })}
                title="Помнить зрителей и здороваться лично"
                hint="Главный выключатель памяти. Выключен — гриб никого не узнаёт и не копит новые записи."
              />
              <QuickSwitch
                checked={settings.greetNew}
                disabled={!settings.memory}
                onChange={(v) => update({ greetNew: v })}
                title="Приветствовать новичков"
                hint="«О, новое лицо! Привет, Аня!» — при первом действии зрителя."
              />
              <QuickSwitch
                checked={settings.greetReturning}
                disabled={!settings.memory}
                onChange={(v) => update({ greetReturning: v })}
                title="Радоваться возвращению"
                hint="«С возвращением! Я тебя помнил» — если зрителя не было дольше паузы."
              />
              <QuickSwitch
                checked={settings.greetTopFriend}
                disabled={!settings.memory}
                onChange={(v) => update({ greetTopFriend: v })}
                title="Выделять главного любимца"
                hint="Топ-1 по заботам (от 3 забот) получает особое приветствие."
              />
              <div className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2.5 sm:col-span-2">
                <div className="flex items-center justify-between text-[0.74rem] font-extrabold text-tea-900">
                  <span>Считать вернувшимся после паузы</span>
                  <span className="font-mono text-[0.74rem] text-tea-800/70">{settings.returningHours} ч</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={48}
                  step={1}
                  value={settings.returningHours}
                  disabled={!settings.memory || !settings.greetReturning}
                  onChange={(e) => update({ returningHours: Number(e.target.value) })}
                  className="mt-1.5 w-full accent-tea-600 disabled:opacity-40"
                  aria-label="Пауза, после которой зритель считается вернувшимся, часов"
                />
              </div>
            </div>
            <p className="mt-2 text-[0.68rem] font-semibold text-tea-800/50">
              Память работает и в пульте, и в OBS-оверлее, и в ИИ-репликах: нейросеть получает сведения о зрителе с
              сервера и обращается к нему по имени.
            </p>
          </div>
        </div>
      )}

      {/* ------------------------------ ГОЛОСА ------------------------------ */}
      {tab === "voices" && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => update({ voice: installed[0] ? piperVoiceString(installed[0].id) : "" })}
              aria-pressed={engine === "piper"}
              className={cn(
                "rounded-2xl border p-3 text-left transition",
                engine === "piper"
                  ? "border-transparent bg-gradient-to-br from-[#f4ecff] to-[#e8fbff] ring-2 ring-[#7b3ff2]/50"
                  : "border-tea-700/15 bg-white/60 hover:border-tea-400",
              )}
            >
              <span className="flex items-center gap-2">
                <Cpu size={15} className="text-[#7b3ff2]" />
                <b className="font-display text-[0.86rem] font-black text-tea-950">Нейросеть · Piper</b>
                {engine === "piper" && <Check size={14} className="ml-auto text-leaf" />}
              </span>
              <span className="mt-1 block text-[0.72rem] font-semibold leading-snug text-tea-900/60">
                Настоящие голоса с интонацией: модель ONNX + фонемы eSpeak, всё внутри приложения. Работает без
                системных голосов и без интернета.
              </span>
            </button>
            <button
              type="button"
              onClick={() => update({ voice: SYSTEM_VOICE })}
              aria-pressed={engine === "system"}
              className={cn(
                "rounded-2xl border p-3 text-left transition",
                engine === "system"
                  ? "border-transparent bg-tea-100 ring-2 ring-tea-500"
                  : "border-tea-700/15 bg-white/60 hover:border-tea-400",
              )}
            >
              <span className="flex items-center gap-2">
                <Waves size={15} className="text-tea-700" />
                <b className="font-display text-[0.86rem] font-black text-tea-950">Системный · Web Speech</b>
                {engine === "system" && <Check size={14} className="ml-auto text-leaf" />}
              </span>
              <span className="mt-1 block text-[0.72rem] font-semibold leading-snug text-tea-900/60">
                Голос операционной системы: набор зависит от Windows / macOS / Linux. Список — ниже, кнопка
                «Голоса системы».
              </span>
            </button>
          </div>

          {noPiperVoice && (
            <p className="rounded-2xl border border-amber-500/30 bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">
              Нейросеть выбрана, но ни одного голоса не установлено — поставить можно ниже, из каталога (одна кнопка).
              Пока фразы молчат: чужим системным голосом говорить не будем.
            </p>
          )}
          {foreignVoice && activeVoice && (
            <p className="rounded-2xl border border-amber-500/30 bg-amber-400/10 px-3 py-2 text-[0.74rem] font-bold text-[#8a6208]">
              Голос «{activeVoice.label}» не русский ({activeVoice.lang || activeVoice.id}). Русские фразы он прочитает с
              чужим акцентом — если нужен русский, выберите Ирину, Дмитрия, Дениса или Руслана.
            </p>
          )}
          {voiceNotice && (
            <p className="rounded-2xl border border-berry/25 bg-berry/10 px-3 py-2 text-[0.74rem] font-bold text-berry">
              {voiceNotice}
            </p>
          )}

          {/* ---------- УСТАНОВЛЕННЫЕ ГОЛОСА ---------- */}
          <div id="settings-my-voices" className="scroll-mt-24 rounded-2xl border border-tea-700/12 bg-white/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                Мои голоса · {installed.length}
              </p>
              <span className="text-[0.66rem] font-bold text-tea-900/40">Модели лежат в папке данных приложения</span>
            </div>

            {installed.length === 0 ? (
              <p className="mt-2 rounded-xl bg-tea-950/[0.04] px-2.5 py-2 text-[0.72rem] font-semibold leading-snug text-tea-900/55">
                Пока ни одного голоса. Выберите русский голос ниже — «Скачать» (60 МБ, один раз) — или принесите свой
                файл: `.onnx` + `.onnx.json` из каталога Piper.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1.5">
                {installed.map((v) => {
                  const value = piperVoiceString(v.id);
                  const selected = engine === "piper" && parsed.id === v.id;
                  return (
                    <li
                      key={v.id}
                      className={cn(
                        "flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-2",
                        selected ? "border-tea-600 bg-tea-100" : "border-tea-700/12 bg-cream-50/70",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <b className="truncate text-[0.82rem] font-black text-tea-950">{v.label}</b>
                          {selected && <Check size={12} className="text-leaf" />}
                        </span>
                        <span className="mt-0.5 block text-[0.68rem] font-semibold text-tea-900/55">
                          {v.lang || "язык не указан"} · {v.quality} · {v.sizeMb} МБ · {Math.round(v.sampleRate / 1000)} кГц
                          {v.numSpeakers > 1 ? ` · ${v.numSpeakers} диктора` : ""}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void playWav(value, "Привет, я чайный гриб. Так я звучу.")}
                        aria-label={`Послушать ${v.label}`}
                        className="grid h-7 w-7 place-items-center rounded-lg bg-white text-tea-700 ring-1 ring-tea-700/15 transition hover:bg-tea-100"
                      >
                        {previewing === value ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => update({ voice: value })}
                        className="rounded-lg bg-tea-950/[0.06] px-2.5 py-1.5 text-[0.68rem] font-extrabold text-tea-800 transition hover:bg-tea-950/10"
                      >
                        {selected ? "Выбран" : "Взять"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteVoice(v.id, v.label)}
                        aria-label={`Удалить ${v.label}`}
                        className="rounded-lg p-1 text-berry/70 transition hover:bg-berry/10 hover:text-berry"
                      >
                        {deleting === v.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {selectedMissing && (
              <p className="mt-2 rounded-xl border border-berry/25 bg-berry/10 px-2.5 py-2 text-[0.72rem] font-bold text-berry">
                Выбранный голос не найден на диске — скачайте его заново или выберите другой.
              </p>
            )}
          </div>

          {/* ---------- УСТАНОВКА ---------- */}
          <div
            className={cn(
              "rounded-2xl border bg-white/60 p-3 transition",
              dragging ? "border-tea-600 ring-2 ring-tea-500/40" : "border-tea-700/12",
            )}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              if (!e.dataTransfer.files?.length) return;
              e.preventDefault();
              setDragging(false);
              void installFiles(e.dataTransfer.files);
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                Каталог голосов · {catalog.presets.length}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void probeSources(job?.voiceId || catalog.presets[0]?.id || "ru_RU-irina-medium")}
                  disabled={probes?.busy}
                  className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.07] px-2.5 py-1.5 text-[0.68rem] font-black uppercase tracking-wide text-tea-800 transition hover:bg-tea-950/12 disabled:opacity-60"
                >
                  {probes?.busy ? <Loader2 size={12} className="animate-spin" /> : <Waves size={12} />} Источники
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.07] px-2.5 py-1.5 text-[0.68rem] font-black uppercase tracking-wide text-tea-800 transition hover:bg-tea-950/12"
                >
                  <Upload size={12} /> Из файла
                </button>
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept=".onnx,.json,application/json"
              className="hidden"
              onChange={(e) => {
                const files = e.target.files;
                e.target.value = "";
                void installFiles(files);
              }}
            />

            {/* прогресс скачивания */}
            {job && (
              <div className="mt-2 rounded-xl border border-tea-700/15 bg-cream-50/90 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2 text-[0.72rem] font-extrabold text-tea-900">
                  <span className="flex items-center gap-1.5">
                    {job.state === "done" ? (
                      <Check size={13} className="text-leaf" />
                    ) : job.state === "error" ? (
                      <Info size={13} className="text-berry" />
                    ) : (
                      <Loader2 size={13} className="animate-spin" />
                    )}
                    {job.state === "downloading"
                      ? `«${job.label}»: качаем ${job.step}`
                      : job.state === "installing"
                        ? `«${job.label}»: распаковываем и проверяем`
                        : job.state === "done"
                          ? `«${job.label}» установлен`
                          : `«${job.label}» не скачался`}
                  </span>
                  {job.state === "downloading" && (
                    <span className="text-tea-900/60">
                      {job.total > 0 ? `${mb(job.received)} из ${mb(job.total)}` : mb(job.received)}
                    </span>
                  )}
                </div>
                {job.state === "downloading" && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-tea-950/10">
                    <div
                      className="h-full rounded-full bg-tea-700 transition-[width] duration-300"
                      style={{ width: `${job.total > 0 ? Math.min(100, Math.round((job.received / job.total) * 100)) : 8}%` }}
                    />
                  </div>
                )}
                {job.source && job.state !== "done" && (
                  <p className="mt-1 truncate text-[0.64rem] font-semibold text-tea-900/40">источник: {job.source}</p>
                )}
                {job.state === "error" && (
                  <div className="mt-1 space-y-1">
                    <p className="text-[0.7rem] font-semibold leading-snug text-berry">{job.error}</p>
                    {job.hint && <p className="text-[0.68rem] font-semibold leading-snug text-tea-900/55">{job.hint}</p>}
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void openLink(job.links.onnx)}
                        className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.07] px-2 py-1 text-[0.64rem] font-extrabold text-tea-800 hover:bg-tea-950/12"
                      >
                        <Link2 size={11} /> модель .onnx
                      </button>
                      <button
                        type="button"
                        onClick={() => void openLink(job.links.json)}
                        className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.07] px-2 py-1 text-[0.64rem] font-extrabold text-tea-800 hover:bg-tea-950/12"
                      >
                        <Link2 size={11} /> конфиг .onnx.json
                      </button>
                      <button
                        type="button"
                        onClick={() => void probeSources(job.voiceId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.07] px-2 py-1 text-[0.64rem] font-extrabold text-tea-800 hover:bg-tea-950/12"
                      >
                        <Waves size={11} /> проверить источники
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(catalog.presets.find((p) => p.id === job.voiceId)?.sources ?? []).map((source) => (
                        <button
                          key={source.id}
                          type="button"
                          onClick={() => void openLink(source.url)}
                          className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.04] px-2 py-1 text-[0.62rem] font-bold text-tea-800/80 hover:bg-tea-950/10"
                        >
                          <Link2 size={10} /> {source.label} · {source.kind === "zip" ? "архив" : "файл"}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setJob(null)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[0.64rem] font-extrabold text-tea-700 hover:bg-tea-950/10"
                      >
                        скрыть
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* источники: кто отвечает и откуда качаем */}
            {sourceRows.length > 0 && (
              <div className="mt-2 rounded-xl border border-tea-700/10 bg-cream-50/70 px-2.5 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[0.64rem] font-black uppercase tracking-wider text-tea-800/60">
                    Источники{probes ? " · проверка" : ` · ${aliveSources} из ${sourceRows.length}`}
                  </p>
                  {probes && !probes.busy && (
                    <button
                      type="button"
                      onClick={() => setProbes(null)}
                      className="text-[0.62rem] font-extrabold text-tea-700 hover:underline"
                    >
                      скрыть
                    </button>
                  )}
                </div>
                <ul className="mt-1 space-y-0.5">
                  {sourceRows.map((row) => (
                    <li key={row.id} className="flex items-start gap-1.5 text-[0.66rem] font-semibold leading-snug">
                      <span
                        className={cn(
                          "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                          row.state === "ok" || row.state === "ready"
                            ? "bg-leaf"
                            : row.state === "failed"
                              ? "bg-berry"
                              : "bg-tea-900/25",
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <b className="text-tea-900">{row.label}</b>
                        <span className="text-tea-900/45"> · {row.kind === "zip" ? "архив" : "модель + конфиг"}</span>
                        {row.state === "ok" || row.state === "ready" ? (
                          <span className="text-tea-900/45">{row.ms ? ` · ${row.ms} мс` : ""}</span>
                        ) : row.state === "failed" ? (
                          <span className="text-berry"> · {row.error || "не отвечает"}</span>
                        ) : (
                          <span className="text-tea-900/40"> · проверяем…</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-[0.62rem] font-semibold leading-snug text-tea-900/45">
                  Если не отвечает ни один — провайдер закрывает доступ к Hugging Face и GitHub. Помогает VPN или
                  прокси, а голос можно поставить «Из файла»: перетащите `.onnx` и `.onnx.json` прямо в это окно.
                </p>
              </div>
            )}

            {/* группы каталога */}
            <div className="mt-2 space-y-1.5">
              {(catalog.groups.length > 0 ? catalog.groups : ["Русские"]).map((group) => {
                const items = catalog.presets.filter((p) => p.group === group);
                if (items.length === 0) return null;
                const open = openGroups[group] ?? group === "Русские";
                const ready = items.filter((p) => p.installed).length;
                return (
                  <div key={group} className="rounded-xl border border-tea-700/10 bg-cream-50/60">
                    <button
                      type="button"
                      onClick={() => setOpenGroups((prev) => ({ ...prev, [group]: !open }))}
                      className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left"
                    >
                      {open ? <ChevronDown size={13} className="text-tea-700" /> : <ChevronRight size={13} className="text-tea-700" />}
                      <b className="text-[0.74rem] font-black text-tea-950">{group}</b>
                      <span className="text-[0.64rem] font-bold text-tea-900/40">
                        {items.length}
                        {ready > 0 ? ` · установлено ${ready}` : ""}
                      </span>
                    </button>
                    {open && (
                      <ul className="space-y-1 px-2 pb-2">
                        {items.map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white/70 px-2 py-1.5 ring-1 ring-tea-700/10">
                            <span className="min-w-0 flex-1">
                              <b className="block truncate text-[0.78rem] font-black text-tea-950">
                                {p.label}
                                <span className="ml-1.5 rounded-full bg-tea-950/[0.07] px-1.5 py-0.5 text-[0.56rem] font-black uppercase tracking-wide text-tea-800/60">
                                  {p.locale.replace("_", "-")} · {p.quality}
                                </span>
                              </b>
                              <span className="text-[0.64rem] font-semibold text-tea-900/55">
                                {p.note} · {p.sizeMb} МБ
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => void copyLink(p.urls.onnx)}
                              aria-label={`Ссылка на ${p.label}`}
                              className="rounded-lg p-1 text-tea-700/70 transition hover:bg-tea-950/10 hover:text-tea-800"
                            >
                              {copied === p.urls.onnx ? <Check size={12} className="text-leaf" /> : <Link2 size={12} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => void startPreset(p)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[0.64rem] font-black uppercase tracking-wide transition",
                                p.installed ? "bg-leaf/20 text-[#3f6b28]" : "bg-tea-950 text-cream-50 hover:bg-tea-800",
                              )}
                            >
                              {job && job.voiceId === p.id && job.state !== "done" && job.state !== "error" ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : p.installed ? (
                                <Check size={12} />
                              ) : (
                                <Download size={12} />
                              )}
                              {p.installed ? "Есть" : "Скачать"}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>

            {/* по прямой ссылке */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <input
                value={installUrl}
                onChange={(e) => setInstallUrl(e.target.value)}
                placeholder="https://…/voice.onnx — скачать по прямой ссылке"
                className="field-input min-w-[12rem] flex-1 text-[0.74rem]"
              />
              <button
                type="button"
                onClick={() => void startUrl()}
                disabled={!installUrl.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.07] px-2.5 py-1.5 text-[0.66rem] font-black uppercase tracking-wide text-tea-800 transition hover:bg-tea-950/12 disabled:opacity-40"
              >
                <Download size={12} /> Скачать
              </button>
            </div>

            <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-tea-950/[0.04] px-2.5 py-2 text-[0.7rem] font-semibold leading-relaxed text-tea-900/55">
              <Info size={12} className="mt-0.5 shrink-0" />
              Каталог — проект Piper; каждая модель со своей лицензией. Кнопка со скрепкой копирует прямую ссылку на
              `.onnx` (рядом лежит `.onnx.json`) — если встроенное скачивание не идёт, скачайте браузером и нажмите
              «Из файла», выбрав сразу оба файла. Первое зеркало — Hugging Face, второе — hf-mirror (на случай
              блокировок).
            </p>
          </div>

          {/* ---------- ТЕМП / ГРОМКОСТЬ / ОБРАЗЦЫ ---------- */}
          <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="flex items-baseline justify-between text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                  Скорость речи
                  <b className="text-tea-900/70">{settings.rate.toFixed(2)}×</b>
                </span>
                <input
                  type="range"
                  min={60}
                  max={160}
                  value={Math.round(settings.rate * 100)}
                  onChange={(e) => update({ rate: Number(e.target.value) / 100 })}
                  className="mt-1 w-full accent-tea-700"
                />
              </label>
              <label className="block">
                <span className="flex items-baseline justify-between text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                  Громкость
                  <b className="text-tea-900/70">{settings.volume}%</b>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.volume}
                  onChange={(e) => update({ volume: Number(e.target.value) })}
                  className="mt-1 w-full accent-tea-700"
                />
              </label>
            </div>
            {engine === "system" && (
              <p className="mt-2 text-[0.68rem] font-semibold text-tea-900/45">
                Высота и тембр у системного голоса — в настройках ОС: наш ползунок на него не влияет.
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SAMPLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => say(s.text)}
                  className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.06] px-2.5 py-1.5 text-[0.68rem] font-extrabold text-tea-800 transition hover:bg-tea-950/10"
                >
                  <MessageCircle size={12} /> {s.label}
                </button>
              ))}
              {replica && (
                <button
                  type="button"
                  onClick={() => say(signaturePhrase(replica))}
                  className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.06] px-2.5 py-1.5 text-[0.68rem] font-extrabold text-tea-800 transition hover:bg-tea-950/10"
                >
                  <Sparkles size={12} /> Реплика из гардероба
                </button>
              )}
            </div>
          </div>

          {/* ---------- СИСТЕМНЫЕ ГОЛОСА ---------- */}
          <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">
                Голоса системы · {voices.length}
              </p>
              <button
                type="button"
                onClick={() => setSystemOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.06] px-2.5 py-1.5 text-[0.68rem] font-extrabold text-tea-800 transition hover:bg-tea-950/10"
              >
                <Monitor size={12} /> {systemOpen ? "Скрыть" : "Показать"}
              </button>
            </div>
            {systemOpen && (
              <div className="mt-2">
                {!supported ? (
                  <p className="rounded-xl border border-berry/25 bg-berry/10 px-2.5 py-2 text-[0.74rem] font-bold text-berry">
                    Этот браузер не умеет системный синтез — работают только нейросетевые голоса.
                  </p>
                ) : voices.length === 0 ? (
                  <p className="rounded-xl bg-tea-950/[0.04] px-2.5 py-2 text-[0.72rem] font-semibold leading-snug text-tea-900/60">
                    Система не отдала ни одного голоса — обычное дело на Linux. Нейросетевые голоса выше работают
                    всегда.
                  </p>
                ) : (
                  <ul className="flex max-h-64 flex-col gap-1 overflow-auto pr-1">
                    {systemVoices.map((v) => (
                      <li key={`${v.name}-${v.lang}`} className="flex items-center gap-2 rounded-lg bg-cream-50/70 px-2 py-1.5">
                        <span className="min-w-0 flex-1 truncate text-[0.76rem] font-bold text-tea-950">{v.name}</span>
                        <span className="text-[0.62rem] font-black uppercase tracking-wide text-tea-900/40">{v.lang || "—"}</span>
                        <button
                          type="button"
                          onClick={() => previewSystem(v.name)}
                          className="rounded-md bg-white p-1 text-tea-700 ring-1 ring-tea-700/15 transition hover:bg-tea-100"
                          aria-label={`Послушать ${v.name}`}
                        >
                          <Play size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => update({ voice: v.name })}
                          className="rounded-md bg-tea-950/[0.06] px-2 py-1 text-[0.64rem] font-extrabold text-tea-800 transition hover:bg-tea-950/10"
                        >
                          {settings.voice === v.name ? "Выбран" : "Взять"}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-tea-700/12 bg-white/60 p-3">
            <label className="min-w-[12rem] flex-1">
              <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Профиль</span>
              <input
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Название профиля, например «Вечерний баритон»"
                className="field-input mt-1"
              />
            </label>
            <button
              type="button"
              onClick={saveProfile}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950 px-3 py-2 text-[0.74rem] font-extrabold text-cream-50 transition hover:bg-tea-800"
            >
              <HardDrive size={13} /> Сохранить в профили
            </button>
          </div>
        </div>
      )}

      {/* ----------------------------- РЕПЛИКИ ----------------------------- */}
      {tab === "phrases" && (
        <div className="mt-4 space-y-4">
          <p className="rounded-xl bg-tea-950/[0.04] px-3 py-2 text-[0.74rem] font-semibold leading-relaxed text-tea-900/60">
            Свой текст на событие важнее встроенного. Подстановки: <code className="font-mono">{"{name}"}</code> — имя
            зрителя, <code className="font-mono">{"{amount}"}</code> — сумма, <code className="font-mono">{"{money}"}</code> —
            сумма со словом «рублей». Пустое поле — встроенная фраза.
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            {SPEECH_EVENTS.map((ev) => {
              const value = settings.phrases?.[ev.code] ?? "";
              const builtin = speechForEvent({ effectCode: ev.code, actorName: "Гость", amount: 500, source: "donation_alerts" });
              return (
                <label key={ev.code} className="block rounded-xl border border-tea-700/12 bg-white/60 px-2.5 py-2">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">{ev.label}</span>
                    {value ? (
                      <button
                        type="button"
                        onClick={() => setPhrase(ev.code, "")}
                        className="inline-flex items-center gap-1 text-[0.62rem] font-black uppercase text-tea-600 hover:underline"
                      >
                        <RotateCcw size={10} /> встроенная
                      </button>
                    ) : null}
                  </span>
                  <input
                    value={value}
                    onChange={(e) => setPhrase(ev.code, e.target.value)}
                    placeholder={builtin ?? "своя фраза"}
                    maxLength={180}
                    className="field-input mt-1 text-[0.8rem]"
                  />
                </label>
              );
            })}
          </div>

          <div className="rounded-xl border border-tea-700/12 bg-white/60 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[0.7rem] font-black uppercase tracking-wider text-tea-800/60">Свои болталки</p>
              {settings.chatterLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => update({ chatterLines: [] })}
                  className="inline-flex items-center gap-1 text-[0.64rem] font-black uppercase text-tea-600 hover:underline"
                >
                  <RotateCcw size={10} /> встроенные
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[0.7rem] font-semibold text-tea-900/50">
              По одной фразе в строке — гриб выбирает случайную, когда болтает сам. Пусто — встроенные реплики по
              настроению. Сейчас своих: {settings.chatterLines.length}.
            </p>
            <textarea
              value={settings.chatterLines.join("\n")}
              onChange={(e) => update({ chatterLines: e.target.value.split("\n").map((l) => l.trim()).filter(Boolean) })}
              rows={5}
              placeholder={"Буль-буль, я тут.\nКто нальёт чаю?\nЯ сегодня задумчивый."}
              className="field-input mt-2 w-full text-[0.82rem]"
            />
          </div>

          <p className="text-[0.72rem] font-bold text-tea-900/45">
            Своих фраз на события: {phraseCodes.length}. Всё сохраняется в базе — и в пульте, и в OBS гриб говорит
            одинаково.
          </p>
        </div>
      )}

      {/* ----------------------------- ПРОФИЛИ ----------------------------- */}
      {/* ----------------------------- ИИ-РЕПЛИКИ ----------------------------- */}
      {tab === "ai" && (
        <div className="mt-4 space-y-3">
          <p className="text-[0.76rem] font-semibold leading-relaxed text-tea-900/60">
            Фразу придумывает языковая модель, а говорит её тот же голос. Бесплатно бывает двумя способами:{" "}
            <b>Ollama</b> на этом компьютере (без интернета и без лимитов) или бесплатный тариф облака — Gemini,
            Groq, OpenRouter. Если модель молчит, гриб скажет обычную заготовку: тишины в эфире не будет.
          </p>

          <details className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2 text-[0.74rem] font-semibold leading-relaxed text-tea-900/60">
            <summary className="cursor-pointer font-extrabold text-tea-800">
              Как настроить пошагово — три бесплатных пути
            </summary>
            <div className="mt-2 space-y-2">
              <p>
                <b>Ollama — бесплатно и без интернета.</b> Поставьте программу с ollama.com, затем в терминале{" "}
                <code className="rounded bg-tea-950/[0.06] px-1">ollama pull qwen2.5:3b</code>. В поле выше выберите
                «Ollama (на этом компьютере)», модель <code className="rounded bg-tea-950/[0.06] px-1">qwen2.5:3b</code>,
                ключ не нужен. Первый ответ может не уложиться в 6 секунд, пока модель грузится в память, — нажмите
                «Проверить» ещё раз.
              </p>
              <p>
                <b>Gemini — бесплатный тариф.</b> Ключ на aistudio.google.com/apikey → провайдер «Google AI Studio
                (Gemini)» → модель <code className="rounded bg-tea-950/[0.06] px-1">gemini-2.5-flash</code> → вставьте
                ключ. Упёрлись в 429 — попробуйте <code>gemini-2.5-flash-lite</code> или подождите минуту.
              </p>
              <p>
                <b>Groq — быстро.</b> Ключ на console.groq.com/keys → «Groq (Llama)» →{" "}
                <code className="rounded bg-tea-950/[0.06] px-1">llama-3.3-70b-versatile</code>.
              </p>
              <p>
                <b>OpenRouter — бесплатные модели.</b> Ключ на openrouter.ai/keys → провайдер «OpenRouter» →
                <code className="rounded bg-tea-950/[0.06] px-1">google/gemma-4-26b-a4b-it:free</code>. Бесплатно — это
                20 запросов в минуту и 50 в сутки (1000, если куплено 10 кредитов). Модели «с размышлениями» не берите:
                они тратят лимит токенов на рассуждения и оставляют реплику пустой.
              </p>
              <p>
                <b>Свой адрес</b> (LM Studio, llama.cpp, vLLM): адрес до <code>/v1</code>, например{" "}
                <code className="rounded bg-tea-950/[0.06] px-1">http://127.0.0.1:1234/v1</code>, модель — как в вашем
                сервере.
              </p>
              <p className="text-tea-900/45">
                Подробная инструкция с таблицей ошибок — <code>docs/AI-REPLIKI.md</code> в папке приложения
                (в десктоп-версии — <code>resources/runtime/docs</code>).
              </p>
            </div>
          </details>

          <button
            type="button"
            onClick={() => setAi({ enabled: !settings.ai.enabled })}
            aria-pressed={settings.ai.enabled}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-[0.78rem] font-extrabold transition",
              settings.ai.enabled ? "bg-tea-700 text-cream-50 hover:bg-tea-600" : "bg-tea-950/[0.07] text-tea-800/70 hover:bg-tea-950/10",
            )}
          >
            <Sparkles size={15} /> {settings.ai.enabled ? "ИИ-реплики включены" : "Включить ИИ-реплики"}
          </button>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">Провайдер</span>
              <select
                value={settings.ai.provider}
                onChange={(e) => {
                  const provider = e.target.value as AiProvider;
                  const preset = aiProviderInfo(provider);
                  // Адрес и модель пресета подставляем сразу — иначе человек
                  // включает ИИ и получает «не задан адрес».
                  update({ ai: { ...settings.ai, provider, baseUrl: "", model: "", key: settings.ai.key } });
                  setAiTest(null);
                  void preset;
                }}
                className="field-input mt-1"
              >
                {AI_PROVIDERS.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">Модель</span>
              <input
                value={settings.ai.model}
                onChange={(e) => setAi({ model: e.target.value })}
                placeholder={aiProviderInfo(settings.ai.provider).model || "например qwen2.5:3b"}
                className="field-input mt-1"
              />
            </label>
          </div>

          <p className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2 text-[0.74rem] font-semibold leading-relaxed text-tea-900/55">
            {aiProviderInfo(settings.ai.provider).note}{" "}
            <span className="text-tea-900/40">
              Спросим: <code>{aiEndpoint(settings.ai).url}</code>
            </span>
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">Адрес API</span>
              <input
                value={settings.ai.baseUrl}
                onChange={(e) => setAi({ baseUrl: e.target.value })}
                placeholder={aiProviderInfo(settings.ai.provider).baseUrl || "http://127.0.0.1:11434/v1"}
                className="field-input mt-1"
              />
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">
                Ключ доступа {settings.ai.hasKey ? "· сохранён" : aiProviderInfo(settings.ai.provider).keyNeeded ? "· нужен" : "· не нужен"}
              </span>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="password"
                  value={settings.ai.key}
                  onChange={(e) => setAi({ key: e.target.value })}
                  placeholder={settings.ai.hasKey ? "•••••• ключ сохранён на сервере" : "вставьте ключ"}
                  autoComplete="off"
                  className="field-input flex-1"
                />
                {settings.ai.hasKey && (
                  <button
                    type="button"
                    onClick={() => void forgetAiKey()}
                    className="rounded-xl bg-berry/10 px-2.5 py-2 text-[0.7rem] font-extrabold text-berry hover:bg-berry/15"
                  >
                    Забыть
                  </button>
                )}
              </div>
            </label>
          </div>

          <p className="text-[0.72rem] font-semibold leading-relaxed text-tea-900/45">
            Адрес вписывается до <code>/v1</code>. Хвосты <code>/models</code> и <code>/chat/completions</code>{" "}
            убираются сами, поэтому адрес можно вставлять прямо из терминала или документации провайдера.
          </p>

          <p className="text-[0.72rem] font-semibold leading-relaxed text-tea-900/45">
            Ключ хранится в настройках на сервере и в браузер не отдаётся — даже ссылка на оверлей с{" "}
            <code>?voice=1</code> его не покажет.
          </p>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">
                Фантазия · {settings.ai.temperature.toFixed(1)}
              </span>
              <input
                type="range"
                min={0}
                max={12}
                value={Math.round(settings.ai.temperature * 10)}
                onChange={(e) => setAi({ temperature: Number(e.target.value) / 10 })}
                className="mt-1 w-full accent-tea-700"
              />
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">
                Длина реплики · {settings.ai.maxChars} зн.
              </span>
              <input
                type="range"
                min={60}
                max={240}
                step={10}
                value={settings.ai.maxChars}
                onChange={(e) => setAi({ maxChars: Number(e.target.value) })}
                className="mt-1 w-full accent-tea-700"
              />
            </label>
            <label className="block">
              <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">
                Запросов в минуту · {settings.ai.perMinute}
              </span>
              <input
                type="range"
                min={1}
                max={20}
                value={settings.ai.perMinute}
                onChange={(e) => setAi({ perMinute: Number(e.target.value) })}
                className="mt-1 w-full accent-tea-700"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[0.7rem] font-black uppercase tracking-wide text-tea-900/45">
              Характер гриба (пусто — встроенный)
            </span>
            <textarea
              value={settings.ai.style}
              onChange={(e) => setAi({ style: e.target.value })}
              rows={2}
              placeholder="например: ворчливый интеллигент, любит каламбуры про чай, зовёт зрителей «дорогие мои»"
              className="field-input mt-1 resize-y"
            />
          </label>

          <div className="rounded-2xl border border-tea-700/12 bg-white/60 p-3">
            <p className="text-[0.72rem] font-black uppercase tracking-wide text-tea-900/45">
              Проверить на живых событиях
            </p>
            <p className="mt-1 text-[0.74rem] font-semibold leading-relaxed text-tea-900/55">
              Тот же путь, что в эфире: модель придумывает фразу и тут же её озвучивает. Каждое нажатие — один
              запрос, считайте лимит провайдера (в настройках {settings.ai.perMinute} в минуту).
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {AI_TESTS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void tryAiLine(preset)}
                  disabled={aiBusy || busy || !settings.ai.enabled}
                  className="inline-flex items-center gap-1 rounded-lg bg-tea-950/[0.06] px-2.5 py-1.5 text-[0.7rem] font-extrabold text-tea-800 transition hover:bg-tea-950/10 disabled:opacity-50"
                >
                  <Volume2 size={12} /> {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void testAi()}
              disabled={aiBusy || busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950/[0.07] px-3 py-2 text-[0.74rem] font-extrabold text-tea-800 hover:bg-tea-950/10 disabled:opacity-50"
            >
              <Sparkles size={13} /> {aiBusy ? "Спрашиваю модель…" : "Проверить"}
            </button>
            {aiTest && aiTest.text && (
              <>
                <button
                  type="button"
                  onClick={() => say(aiTest.text)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950/[0.07] px-3 py-2 text-[0.74rem] font-extrabold text-tea-800 hover:bg-tea-950/10"
                >
                  <Volume2 size={13} /> Озвучить
                </button>
                <button
                  type="button"
                  onClick={() => void tryAiLine({ body: aiLast ?? AI_TESTS[0].body })}
                  disabled={aiBusy || busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-tea-950/[0.07] px-3 py-2 text-[0.74rem] font-extrabold text-tea-800 hover:bg-tea-950/10 disabled:opacity-50"
                >
                  <Sparkles size={13} /> Ещё вариант
                </button>
              </>
            )}
            {aiTest && (
              <p
                className={cn(
                  "text-[0.74rem] font-bold leading-snug",
                  aiTest.source === "ai" ? "text-tea-700" : aiTest.source === "fallback" ? "text-[#8a6208]" : "text-berry",
                )}
              >
                {aiTest.source === "ai" && (
                  <>«{aiTest.text}» — модель ответила{aiTest.ms ? ` за ${aiTest.ms} мс` : ""}. «Озвучить» прочитает её голосом</>
                )}
                {aiTest.source === "fallback" && (
                  <>
                    Модель не ответила ({aiTest.error ?? "без причины"}) — сказали бы заготовку «{aiTest.text}»
                  </>
                )}
                {aiTest.source === "error" && <>Не выйдет: {aiTest.error}</>}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "profiles" && (
        <div className="mt-4 space-y-3">
          <p className="text-[0.76rem] font-semibold leading-relaxed text-tea-900/60">
            Профиль — сохранённый «свой голос»: модель Piper или системный, плюс скорость и громкость. Удобно держать
            «Гриб-диктор» для вечерних эфиров и «Шёпот» для утренних.
          </p>
          {settings.profiles.length === 0 ? (
            <p className="rounded-xl border border-tea-700/12 bg-cream-50/70 px-3 py-2 text-[0.76rem] font-semibold text-tea-900/50">
              Пока пусто. Настройте голос на вкладке «Голоса» и нажмите «Сохранить в профили».
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {settings.profiles.map((p) => {
                const activeProfile = p.rate === settings.rate && p.pitch === settings.pitch && p.voice === settings.voice;
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-cream-50/80 px-2.5 py-2 ring-1 ring-tea-700/10">
                    <span className="min-w-0 flex-1">
                      <b className="text-[0.82rem] font-black text-tea-950">{p.label}</b>
                      <span className="ml-2 text-[0.68rem] font-semibold text-tea-900/50">
                        {voiceLabelOf(p.voice, installed)} · {p.rate.toFixed(2)}×
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => update({ voice: p.voice, rate: p.rate, pitch: p.pitch })}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[0.7rem] font-extrabold transition",
                        activeProfile ? "bg-leaf/20 text-[#3f6b28]" : "bg-tea-950/[0.06] text-tea-800 hover:bg-tea-950/10",
                      )}
                    >
                      {activeProfile ? <Check size={12} /> : <Sparkles size={12} />}
                      {activeProfile ? "Включён" : "Применить"}
                    </button>
                    <button
                      type="button"
                      onClick={() => update({ profiles: settings.profiles.filter((x) => x.id !== p.id) })}
                      className="rounded-lg p-1 text-berry/70 transition hover:bg-berry/10 hover:text-berry"
                      aria-label={`Удалить голос ${p.label}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {notice && <p className="mt-3 text-[0.76rem] font-bold text-[#8a6208]">{notice}</p>}
      <p className="mt-3 flex items-center gap-1.5 text-[0.72rem] font-bold text-tea-900/45">
        {busy ? <Loader2 size={12} className="animate-spin" /> : saved ? <Check size={12} className="text-leaf" /> : null}
        {busy ? "Сохраняем…" : saved ? "Сохранено — голос общий для пульта и OBS" : "Изменения сохраняются сами"}
      </p>
    </section>
  );
}
