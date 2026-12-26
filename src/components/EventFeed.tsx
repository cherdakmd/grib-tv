import { Gift, HeartHandshake, MessageCircle, Sparkles } from "lucide-react";
import { cn, formatAmount, timeAgo, type EventDTO } from "@/lib/game";
import { DEFAULT_EFFECTS } from "@/lib/game";
import EffectIcon from "./EffectIcon";
import { LogoMark } from "./Logo";
import { TwitchIcon } from "./BrandIcons";

const SOURCE_META: Record<string, { label: string; badge: string; name: string }> = {
  channel_points: { label: "БАЛЛЫ", badge: "bg-twitch/12 text-twitch-deep ring-twitch/25", name: "text-twitch-deep" },
  // Легаси-записи до 1.15.0: команд чата больше нет, но журнал хранит историю.
  twitch_chat: { label: "TWITCH", badge: "bg-twitch/12 text-twitch-deep ring-twitch/25", name: "text-twitch-deep" },
  twitch_pubsub: { label: "TWITCH", badge: "bg-twitch/12 text-twitch-deep ring-twitch/25", name: "text-twitch-deep" },
  donation_alerts: { label: "DONATION ALERTS", badge: "bg-donate/10 text-donate-deep ring-donate/30", name: "text-donate-deep" },
  web: { label: "ЛАБ", badge: "bg-tea-500/12 text-tea-700 ring-tea-500/25", name: "text-tea-700" },
  system: { label: "СИСТЕМА", badge: "bg-black/8 text-tea-800 ring-black/10", name: "text-tea-800" },
};

const DELTA_SHORT: Record<string, string> = {
  health: "ЗДР",
  growth: "РОСТ",
  happiness: "НАСТР",
  fermentation: "БРОЖ",
  sugarGrams: "САХАР",
  volumeMl: "ОБЪЁМ",
};

function iconForEvent(e: EventDTO) {
  const def = DEFAULT_EFFECTS.find((d) => d.code === e.effectCode);
  if (def) return <EffectIcon name={def.icon} size={15} strokeWidth={2.4} />;
  if (e.effectCode === "chat") {
    if (e.source === "channel_points" || e.source === "twitch_chat" || e.source === "twitch_pubsub")
    return <TwitchIcon size={15} />;
    return <MessageCircle size={15} strokeWidth={2.4} />;
  }
  if (e.source === "donation_alerts") return e.amount && e.amount >= 300 ? <Gift size={15} strokeWidth={2.4} /> : <HeartHandshake size={15} strokeWidth={2.4} />;
  return <Sparkles size={15} strokeWidth={2.4} />;
}

export function DeltaChips({ deltas }: { deltas: Record<string, number> }) {
  const entries = Object.entries(deltas ?? {}).filter(([, v]) => Number(v) !== 0);
  if (entries.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {entries.map(([key, value]) => {
        const positive = value > 0;
        return (
          <span
            key={key}
            className={cn(
              "rounded-md px-1.5 py-0.5 font-mono text-[0.62rem] font-extrabold tabular-nums",
              positive ? "bg-leaf/12 text-[#3f6b28]" : "bg-berry/10 text-berry",
            )}
          >
            {DELTA_SHORT[key] ?? key} {positive ? "+" : ""}
            {value}
          </span>
        );
      })}
    </div>
  );
}

export default function EventFeed({
  events,
  emptyText = "Пока тихо… Напиши в чат или отправь донат!",
  compact = false,
}: {
  events: EventDTO[];
  emptyText?: string;
  compact?: boolean;
}) {
  if (!events || events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-tea-700/20 bg-cream-50/60 px-6 py-12 text-center">
        <LogoMark size={46} className="opacity-70" />
        <p className="max-w-[26ch] text-sm font-semibold text-tea-800/70">{emptyText}</p>
      </div>
    );
  }

  return (
    <ul className={cn("flex flex-col", compact ? "gap-1.5" : "gap-2.5")}>
      {events.map((e) => {
        const meta = SOURCE_META[e.source] ?? SOURCE_META.web;
        const isDonation = e.source === "donation_alerts" && typeof e.amount === "number" && e.amount > 0;
        return (
          <li
            key={e.id}
            className={cn(
              "pop-in rounded-2xl border px-3 py-2.5 transition-colors",
              isDonation
                ? "border-donate/25 bg-gradient-to-br from-donate/[0.08] to-amber-400/[0.07]"
                : "border-tea-700/10 bg-white/70 hover:bg-white",
            )}
          >
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "grid h-8 w-8 shrink-0 place-items-center rounded-xl ring-1",
                  isDonation ? "bg-donate/12 text-donate-deep ring-donate/25" : meta.badge,
                )}
              >
                {iconForEvent(e)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className={cn("truncate text-[0.82rem] font-extrabold", meta.name)}>{e.actorName}</span>
                  <span className={cn("rounded-md px-1.5 py-px text-[0.58rem] font-black tracking-[0.12em] ring-1", meta.badge)}>
                    {meta.label}
                  </span>
                  {isDonation && (
                    <span className="rounded-md bg-donate px-1.5 py-px font-display text-[0.66rem] font-extrabold text-white shadow-sm">
                      {formatAmount(e.amount as number, e.currency)}
                    </span>
                  )}
                  <span className="ml-auto shrink-0 text-[0.66rem] font-bold text-tea-800/45">{timeAgo(e.createdAt)}</span>
                </div>
                <p className="mt-0.5 truncate text-[0.72rem] font-bold text-tea-800/70">{e.effectLabel}</p>
              </div>
            </div>

            {e.message && (
              <p className="mt-1.5 break-words rounded-xl bg-tea-950/[0.04] px-2.5 py-1.5 text-[0.86rem] font-semibold leading-snug text-tea-950/85">
                {e.message}
              </p>
            )}

            {e.reaction && (
              <p className="mt-1.5 flex items-start gap-1.5 px-0.5 text-[0.78rem] font-semibold italic leading-snug text-tea-700">
                <LogoMark size={17} className="mt-px shrink-0" />
                <span>{e.reaction}</span>
              </p>
            )}

            <DeltaChips deltas={e.deltas} />
          </li>
        );
      })}
    </ul>
  );
}
