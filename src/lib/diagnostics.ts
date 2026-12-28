import { desc, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { schemaIssues } from "@/db/bootstrap";
import { normalizeSpeechSettings } from "@/lib/speech";
import { aiEndpoint, aiProviderInfo, aiReadiness } from "@/lib/ai";
import { effectiveVoice, listPiperVoices } from "@/lib/voice/piper";
import { isRussianVoice, parseVoice } from "@/lib/voice/catalog";
import { donations, influenceEvents } from "@/db/schema";
import { twitchStatus } from "./integrations/twitch";
import { daStatus, peekDonationAlerts } from "./donationalerts";
import { REQUIRED_REWARD_SCOPE, rewardsStatus } from "./twitch-rewards";
import { donationPollerState } from "./donation-poller";
import { rewardPollerState } from "./reward-poller";

// ===========================================================================
// diagnostics.ts — «дошло ли до гриба?» одним экраном.
//
// Вместо угадывания («донат отправил, а гриб молчит») сервер проверяет всю
// цепочку: токены → права → API DonationAlerts → награды за баллы → журнал
// событий. Каждая строка отвечает на вопрос и подсказывает действие.
// ===========================================================================

export type CheckLevel = "ok" | "warn" | "fail";

export type DiagCheck = {
  id: string;
  label: string;
  level: CheckLevel;
  detail: string;
  hint?: string;
};

export type DiagnosticsReport = {
  generatedAt: string;
  ok: boolean;
  checks: DiagCheck[];
};

const minutesSince = (iso: string | null): number | null =>
  iso ? Math.round((Date.now() - new Date(iso).getTime()) / 60000) : null;

export async function runDiagnostics(): Promise<DiagnosticsReport> {
  const [twitch, da, rewards] = await Promise.all([twitchStatus(), daStatus(), rewardsStatus()]);
  const settingsRow = await db.query.appSettings.findFirst();
  const speech = normalizeSpeechSettings((settingsRow as { speech?: unknown } | undefined)?.speech);
  const parsedVoice = parseVoice(speech.voice);
  const installedVoices = parsedVoice.engine === "piper" ? await listPiperVoices() : [];
  const speakingVoice = parsedVoice.engine === "piper" ? await effectiveVoice(parsedVoice.id) : null;
  const daPeek = await peekDonationAlerts();
  const donationPoll = donationPollerState();
  const rewardPoll = rewardPollerState();

  const [donationRows, recentEvents] = await Promise.all([
    db.select({ amount: donations.amount, createdAt: donations.createdAt, donorName: donations.donorName }).from(donations).orderBy(desc(donations.createdAt)).limit(1),
    db.select({ count: sql<number>`count(*)::int` }).from(influenceEvents).where(gte(influenceEvents.createdAt, new Date(Date.now() - 30 * 60 * 1000))),
  ]);
  const lastDonation = donationRows[0] ?? null;

  const checks: DiagCheck[] = [];

  // --- Схема базы: недоприменённые операторы -------------------------------
  // Если какой-то оператор DDL не прошёл, приложение работает без этой мелочи,
  // но лучше показать это здесь — иначе непонятно, почему «нет сцен» или «нет
  // напоминаний».
  const schemaWarnings = schemaIssues();
  checks.push({
    id: "schema",
    label: "Схема базы",
    level: schemaWarnings.length === 0 ? "ok" : "warn",
    detail:
      schemaWarnings.length === 0
        ? "Все таблицы и индексы на месте"
        : `Не применилось операторов: ${schemaWarnings.length} — ${schemaWarnings[0].error}`,
    hint: schemaWarnings.length ? "Обновите приложение; если повторяется — пришлите этот отчёт." : undefined,
  });

  // --- Twitch: токен -------------------------------------------------------
  checks.push(
    twitch.connected
      ? {
          id: "twitch-token",
          label: "Токен Twitch",
          level: "ok",
          detail: `@${twitch.login ?? "аккаунт"} · режим ${twitch.mode ?? "oauth"} · прав: ${twitch.scopes.length}`,
        }
      : {
          // Не подключён — это не поломка, а «ещё не настроено»: пульт, звук и
          // донаты-вебхук живут и без Twitch. Красным красим только битый токен.
          id: "twitch-token",
          label: "Токен Twitch",
          level: twitch.expired ? "fail" : "warn",
          detail: twitch.expired ? "Токен истёк — переподключите Twitch" : "Twitch не подключён",
          hint: "Шаг 1 на этой странице: «Подключить по коду» или «OAuth с redirect».",
        },
  );

  // --- Twitch: права -------------------------------------------------------
  const missing = ["chat:read", REQUIRED_REWARD_SCOPE].filter((s) => !twitch.scopes.includes(s));
  checks.push(
    !twitch.connected
      ? { id: "twitch-scopes", label: "Права токена", level: "warn", detail: "Токена нет — права неизвестны" }
      : missing.length === 0
        ? { id: "twitch-scopes", label: "Права токена", level: "ok", detail: `chat:read, ${REQUIRED_REWARD_SCOPE}` }
        : {
            id: "twitch-scopes",
            label: "Права токена",
            level: missing.includes("chat:read") ? "fail" : "warn",
            detail: `Не хватает: ${missing.join(", ")}`,
            hint: `Переподключите Twitch — приложение просит оба права сразу. Без ${REQUIRED_REWARD_SCOPE} баллы канала работать не будут.`,
          },
  );

  // --- DonationAlerts: подключение ----------------------------------------
  checks.push(
    da.connected
      ? {
          id: "donations-auth",
          label: "DonationAlerts: авторизация",
          level: "ok",
          detail: `Подключено${da.accountName ? ` как ${da.accountName}` : ""}${da.expired ? " · токен истёк" : ""}`,
        }
      : {
          id: "donations-auth",
          label: "DonationAlerts: авторизация",
          level: da.expired ? "fail" : "warn",
          detail: da.expired ? "Токен истёк — переподключите DonationAlerts" : "DonationAlerts не подключён",
          hint: "Шаг 2: заполните Client ID/Secret приложения DonationAlerts и нажмите «Подключить DonationAlerts». Вебхук без туннеля до localhost не достучится — нужен именно OAuth.",
        },
  );

  // --- DonationAlerts: видит ли API донаты --------------------------------
  if (!daPeek.ok) {
    checks.push({
      id: "donations-api",
      label: "DonationAlerts: API",
      level: da.connected ? "fail" : "warn",
      detail: daPeek.error ?? "Не удалось прочитать алерты",
      hint: da.connected ? "Проверьте интернет и переподключите DonationAlerts." : "Сначала подключите DonationAlerts по OAuth.",
    });
  } else if (daPeek.count === 0) {
    checks.push({
      id: "donations-api",
      label: "DonationAlerts: API",
      level: "warn",
      detail: "API отвечает, но список донатов пуст",
      hint: "Тестовый донат из кабинета DonationAlerts иногда не попадает в API. Сделайте реальный донат (можно минимальный) или включите тестовый алерт с реальной суммой.",
    });
  } else {
    checks.push({
      id: "donations-api",
      label: "DonationAlerts: API",
      level: "ok",
      detail: `API отдал ${daPeek.count} последних донатов${
        daPeek.newest ? ` · свежий: ${daPeek.newest.amount} ${daPeek.newest.currency} от ${daPeek.newest.username ?? "анонима"}` : ""
      }`,
    });
  }

  // --- Донаты: автоопрос ---------------------------------------------------
  checks.push(
    !da.connected
      ? {
          id: "donations-poll",
          label: "Автосинхронизация донатов",
          level: "warn",
          detail: "Ждёт подключения DonationAlerts",
          hint: "Опрос включается сам, как только появится OAuth-токен DonationAlerts.",
        }
      : {
          id: "donations-poll",
          label: "Автосинхронизация донатов",
          level: donationPoll.lastError ? "fail" : donationPoll.lastRun ? "ok" : "warn",
          detail: donationPoll.lastError
            ? donationPoll.lastError
            : donationPoll.lastRun
              ? `Опрос раз в 30 с · последний ${minutesSince(donationPoll.lastRun)} мин назад · применено ${donationPoll.lastApplied}`
              : "Тикер ещё не сработал — откройте пульт или оверлей",
          hint: donationPoll.lastError ? "Нажмите «Синхронизировать донаты» в карточке — там будет текст ошибки." : undefined,
        },
  );

  // --- Донаты: что попало в базу ------------------------------------------
  checks.push({
    id: "donations-db",
    label: "Донаты в базе",
    level: lastDonation ? "ok" : "warn",
    detail: lastDonation
      ? `Последний: ${lastDonation.amount} ₽ от ${lastDonation.donorName}, ${minutesSince(lastDonation.createdAt.toISOString())} мин назад`
      : "Ни одного доната в базе",
    hint: lastDonation ? undefined : "Донат ещё не дошёл до движка: смотрите строки выше — авторизация и автосинхронизация.",
  });

  // --- Баллы канала: права и награды --------------------------------------
  checks.push(
    rewards.canManage
      ? { id: "rewards-manage", label: `Награды за баллы: доступ`, level: "ok", detail: `Канал @${rewards.login ?? "—"} · управление наградами разрешено` }
      : {
          id: "rewards-manage",
          label: "Награды за баллы: доступ",
          // Без Twitch управлять нечем — это предупреждение. Ошибкой считаем
          // только случай, когда токен есть, а прав на награды не хватает.
          level: twitch.connected ? "fail" : "warn",
          detail: twitch.connected ? (rewards.error ?? "Нет доступа к наградам") : "Twitch не подключён — награды не нужны",
          hint: `Нужен токен с правом ${REQUIRED_REWARD_SCOPE}: переподключите Twitch на шаге 1.`,
        },
  );

  const created = rewards.rewards.filter((r) => r.twitchRewardId).length;
  checks.push({
    id: "rewards-created",
    label: "Награды созданы в Twitch",
    level: created > 0 ? "ok" : "warn",
    detail: created > 0 ? `${created} из ${rewards.rewards.length} наград привязаны к Twitch` : "Ни одна награда не создана в Twitch",
    hint:
      created > 0
        ? undefined
        : "Без созданных наград зритель не может потратить баллы. На шаге 1 в карточке «Награды за баллы канала» выберите план и нажмите «Создать в Twitch».",
  });

  checks.push(
    !twitch.connected
      ? {
          id: "rewards-poll",
          label: "Опрос погашений за баллы",
          level: "warn",
          detail: "Ждёт подключения Twitch",
          hint: "Погашения опрашиваются сами, пока приложение открыто на стриме.",
        }
      : {
          id: "rewards-poll",
          label: "Опрос погашений за баллы",
          level: rewardPoll.lastError ? "fail" : rewardPoll.lastRun ? "ok" : "warn",
          detail: rewardPoll.lastError
            ? rewardPoll.lastError
            : rewardPoll.lastRun
              ? `Опрос раз в 10 с · последний ${minutesSince(rewardPoll.lastRun)} мин назад · применено ${rewardPoll.lastProcessed}`
              : "Тикер ещё не сработал — откройте пульт или оверлей",
        },
  );

  // --- Голос гриба ---------------------------------------------------------
  // Раньше при выборе «Нейросеть» без установленной модели приложение молча
  // переходило на системный голос — и могло заговорить украинским или
  // английским. Теперь это видно здесь.
  checks.push(
    parsedVoice.engine === "system"
      ? {
          id: "voice-engine",
          label: "Голос гриба",
          level: "warn",
          detail: "Выбран системный Web Speech — звучание зависит от голосов Windows / macOS / Linux",
          hint: "Для стабильного русского голоса выберите «Нейросеть · Piper» и поставьте модель в «Настройки → Голос и реплики».",
        }
      : !speakingVoice
        ? {
            id: "voice-engine",
            label: "Голос гриба",
            level: "warn",
            detail: installedVoices.length === 0 ? "Нейросеть выбрана, но ни одного голоса не установлено" : "Выбранный голос не найден на диске",
            hint: "Поставьте голос одной кнопкой из каталога: «Настройки → Голос и реплики → Каталог голосов».",
          }
        : !isRussianVoice(speakingVoice)
          ? {
              id: "voice-engine",
              label: "Голос гриба",
              level: "warn",
              detail: `Голос «${speakingVoice.label}» (${speakingVoice.lang}) не русский — фразы прочитает с акцентом`,
              hint: "Русские голоса каталога: Ирина, Дмитрий, Денис, Руслан. Остальные — для мемов и цитат.",
            }
          : {
              id: "voice-engine",
              label: "Голос гриба",
              level: "ok",
              detail: `${speakingVoice.label} · ${speakingVoice.lang} · ${speakingVoice.quality} · ${speakingVoice.sampleRate} Гц`,
            },
  );

  // --- ИИ-реплики ----------------------------------------------------------
  // Включены — хорошо, но честно показываем, куда уходит запрос и есть ли ключ.
  const ai = speech.ai;
  const aiInfo = aiProviderInfo(ai.provider);
  const aiUrl = aiEndpoint(ai).url;
  const aiReady = aiReadiness(ai);
  if (ai.enabled) {
    checks.push(
      aiReady.ok
        ? {
            id: "ai-lines",
            label: "ИИ-реплики",
            level: "ok",
            detail: `${aiInfo.label} · ${aiEndpoint(ai).model}${ai.key ? " · ключ есть" : " · без ключа"} → ${aiUrl}`,
          }
        : {
            id: "ai-lines",
            label: "ИИ-реплики",
            level: "warn",
            detail: `Включены, но не заработают: ${aiReady.reason}`,
            hint: aiReady.hint,
          },
    );
  }

  // --- Журнал событий ------------------------------------------------------
  const events = recentEvents[0]?.count ?? 0;
  checks.push({
    id: "journal",
    label: "Журнал событий",
    level: events > 0 ? "ok" : "warn",
    detail: events > 0 ? `${events} событий за 30 минут` : "За 30 минут событий не было",
    hint: events > 0 ? undefined : "Если чат пишет, а событий нет — смотрите строку «Чат в релее».",
  });

  return {
    generatedAt: new Date().toISOString(),
    ok: checks.every((c) => c.level !== "fail"),
    checks,
  };
}
