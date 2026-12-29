import { Candy, CupSoda, Dna, Eye, Heart, Sparkles } from "lucide-react";
import { cn, formatNumber, MOOD_META, stageMeta, TEA_TYPES, TOXIC_AT, type EventDTO, type MushroomDTO } from "@/lib/game";
import { actionClass, type TankReaction } from "@/lib/reactions";
import { formatMl, jarStateOf } from "@/lib/jar";
import { useTankReaction } from "@/lib/use-tank-reaction";
import MushroomTank from "./MushroomTank";
import TankReactions from "./TankReactions";
import StatMeter from "./StatMeter";
import { DonationAlertsMark, TwitchIcon } from "./BrandIcons";

export type Floater = { id: number; text: string; tone: "good" | "bad" | "info"; left: number };

export default function TankStage({
  mushroom,
  channel,
  viewers,
  floaters,
  banner,
  events,
  reaction,
}: {
  mushroom: MushroomDTO;
  channel: string;
  viewers: number;
  floaters: Floater[];
  banner: EventDTO | null;
  /** Журнал: по нему рождается анимационная реакция банки. */
  events?: EventDTO[];
  /** Готовая реакция (оверлей передаёт свою), иначе берём из журнала. */
  reaction?: { id: string; reaction: TankReaction } | null;
}) {
  // Вспышка на каждое новое событие: пузыри, сердечки, монеты, мутации.
  const autoReaction = useTankReaction(reaction ? undefined : events);
  const active = reaction ?? autoReaction;
  const stage = stageMeta(mushroom.stage);
  const mood = MOOD_META[mushroom.mood] ?? MOOD_META.calm;
  // Donation banners come in three flavours so a 5000 ₽ alert does not look
  // like a 99 ₽ one: warm support → royal feed → mythic mutation/combo.
  const bannerAmount = banner?.amount ?? 0;
  const bannerTier =
    bannerAmount >= 1000
      ? {
          kicker: "Мифический донат",
          gradient: "from-[#7b3ff2] via-[#c026d3] to-[#f59e0b]",
          glow: "rgba(192,38,211,0.8)",
          accent: "#e9c8ff",
          icon: "✨",
        }
      : bannerAmount >= 300
        ? {
            kicker: "Царская подача",
            gradient: "from-[#b8860b] via-[#d8a53b] to-[#ffe08a]",
            glow: "rgba(216,165,59,0.85)",
            accent: "#ffe7a3",
            icon: "👑",
          }
        : {
            kicker: "Тёплая поддержка",
            gradient: "from-donate-deep via-donate to-[#ff8a5c]",
            glow: "rgba(255,90,44,0.85)",
            accent: "#ffb59c",
            icon: "💛",
          };
  const toxic = mushroom.toxicity >= TOXIC_AT;
  const jar = jarStateOf(mushroom);
  return (
    <div className="relative overflow-hidden rounded-[2rem] border border-tea-950/60 shadow-[0_40px_90px_-40px_rgba(36,18,6,0.85)]">
      {/* dark theater background */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#43290f] via-[#2c1908] to-[#180c04]" />
      <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-tea-400/25 blur-3xl" />
      <div className="absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-twitch/20 blur-3xl" />
      <div className="absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 rounded-full bg-amber-300/10 blur-3xl" />
      {/* фотостудия: тёплый ключевой свет сверху и мягкая виньетка по краям —
          сцена выглядит объёмнее, а стеклянная банка — контрастнее */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_75%_at_50%_-10%,rgba(255,214,150,0.18),transparent_58%)]" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(92%_92%_at_50%_42%,transparent_46%,rgba(10,5,2,0.55)_100%)]" />

      <div className="relative">
        {/* top stream bar */}
        <div className="flex items-center gap-2.5 px-5 pt-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-red-500/15 px-3 py-1.5 text-[0.68rem] font-black tracking-[0.18em] text-red-300 ring-1 ring-red-400/30">
            <span className="live-dot h-2 w-2 rounded-full bg-red-500" />
            LIVE
          </span>
          <span className="hidden items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.7rem] font-extrabold text-cream-100/85 ring-1 ring-white/10 sm:inline-flex">
            <TwitchIcon size={13} className="text-[#c9b2ff]" />
            {channel}
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5 text-[0.72rem] font-extrabold tabular-nums text-cream-100/85 ring-1 ring-white/10">
            <Eye size={14} />
            {formatNumber(viewers)}
          </span>
        </div>

        {/* title */}
        <div className="px-5 pt-3 text-center">
          <h2 className="font-display text-[1.7rem] font-black leading-tight text-cream-50 drop-shadow sm:text-3xl">
            {mushroom.name}
          </h2>
          <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[0.68rem] font-extrabold uppercase tracking-[0.22em] text-tea-200/85">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 tracking-normal",
                toxic ? "bg-[#e04a3a]/20 text-[#ffb59c] ring-1 ring-[#e04a3a]/40" : "bg-white/10 text-cream-100",
              )}
              title={mood.hint}
            >
              {mood.emoji} {mood.label}
            </span>
            {stage.emoji} {stage.label} · {TEA_TYPES[mushroom.teaType]?.label ?? "Домашний чай"} · {mushroom.ageDays} дн
            {mushroom.mutation > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 text-[#e6c8ff]">
                <Dna size={12} /> мутаций: {mushroom.mutation}
              </span>
            )}
          </p>
        </div>

        {/* tank + overlays */}
        <div className="relative mx-auto w-full max-w-[330px] px-2">
          {/* дышащее свечение под банкой — живёт всегда, цвет зависит от настроения */}
          <span
            aria-hidden
            className="tank-aura pointer-events-none absolute inset-x-6 bottom-2 top-8 rounded-[50%] blur-2xl"
            style={{ background: active?.reaction.color ? `${active.reaction.color}22` : "rgba(169,224,107,0.10)" }}
          />
          {/* фоновые споры: сцена не бывает полностью статичной даже без событий */}
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={`spore-${i}`}
              aria-hidden
              className="ambient-spore"
              style={{ left: `${18 + i * 16}%`, animationDelay: `${i * 2.4}s`, animationDuration: `${13 + i * 1.7}s` }}
            />
          ))}
          <div className={cn("relative", active ? actionClass(active.reaction.action) : undefined)} key={active?.id ?? "idle"}>
          <MushroomTank
            name={mushroom.name}
            teaType={mushroom.teaType}
            liquidColor={mushroom.liquidColor}
            growth={mushroom.growth}
            happiness={mushroom.happiness}
            stage={mushroom.stage}
            mutation={mushroom.mutation}
            look={mushroom}
            volumeMl={mushroom.volumeMl}
            cleanliness={mushroom.cleanliness}
            sleeping={mushroom.sleeping}
            hatchProgress={mushroom.hatchProgress}
            ageDays={mushroom.ageDays}
            ailments={mushroom.ailments.map((a) => a.id)}
            dead={mushroom.dead}
            className="h-auto w-full drop-shadow-[0_30px_40px_rgba(0,0,0,0.45)]"
          />
            {/* частицы поверх банки */}
            <TankReactions reaction={active?.reaction ?? null} runId={active?.id} />
          </div>

          {/* состояние банки: перелив или усыхание — видно сразу */}
          {(jar.zone === "overflow" || jar.danger || mushroom.dead) && (
            <div className="pointer-events-none absolute inset-x-3 top-1 z-20 flex flex-col items-center gap-1">
              {mushroom.dead ? (
                <span className="rounded-full bg-[#3a1010]/90 px-3 py-1 text-[0.66rem] font-black uppercase tracking-[0.16em] text-[#ffb3b3] ring-1 ring-[#e04a3a]/50">
                  💀 Гриб засох — полейте и полечите
                </span>
              ) : jar.zone === "overflow" ? (
                <span className="rounded-full bg-[#3a1a08]/90 px-3 py-1 text-[0.66rem] font-black uppercase tracking-[0.16em] text-[#ffd166] ring-1 ring-[#e0a83c]/50">
                  🌊 Перелив · порча ×{jar.spoil}
                </span>
              ) : (
                <span className="rounded-full bg-[#3a1a08]/90 px-3 py-1 text-[0.66rem] font-black uppercase tracking-[0.16em] text-[#ffb59c] ring-1 ring-[#e04a3a]/40">
                  🏜️ {jar.label} · {formatMl(jar.ml)}
                </span>
              )}
            </div>
          )}

          {/* floating delta feedback */}
          <div className="pointer-events-none absolute inset-0 overflow-visible">
            {floaters.map((f) => (
              <span
                key={f.id}
                className={cn(
                  "floater absolute top-[42%] whitespace-nowrap rounded-full px-2.5 py-1 font-display text-[0.72rem] font-black shadow-lg",
                  f.tone === "good" && "bg-[#a9e06b] text-[#2c4d12]",
                  f.tone === "bad" && "bg-[#ff8fa8] text-[#5c1226]",
                  f.tone === "info" && "bg-cream-50 text-tea-800",
                )}
                style={{ left: `${f.left}%` }}
              >
                {f.text}
              </span>
            ))}
          </div>

          {/* donation alert banner */}
          {banner && (
            <div key={banner.id} className="banner-drop absolute inset-x-0 top-1 z-10 px-2">
              <div
                className={cn("relative overflow-hidden rounded-2xl bg-gradient-to-r p-[1.5px]", bannerTier.gradient)}
                style={{ boxShadow: `0 24px 60px -18px ${bannerTier.glow}` }}
              >
                <div className="flex items-center gap-3 rounded-2xl bg-[#2a1206]/92 px-3.5 py-2.5 backdrop-blur">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-donate/20">
                    <DonationAlertsMark size={26} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className="flex items-center gap-1 text-[0.58rem] font-black uppercase tracking-[0.22em]"
                      style={{ color: bannerTier.accent }}
                    >
                      <span aria-hidden>{bannerTier.icon}</span> {bannerTier.kicker} · {banner.effectLabel}
                    </p>
                    <p className="truncate text-sm font-black text-cream-50">
                      {banner.actorName}
                      {typeof banner.amount === "number" && (
                        <span className="ml-1.5 font-display text-[#ffd166]">
                          {banner.amount.toLocaleString("ru-RU")} {banner.currency === "RUB" ? "₽" : banner.currency}
                        </span>
                      )}
                    </p>
                    {banner.message && <p className="truncate text-[0.7rem] font-semibold text-cream-100/75">«{banner.message}»</p>}
                  </div>
                  <Sparkles size={18} className="shrink-0" style={{ color: bannerTier.accent }} />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* vitals */}
        <div className="relative px-5 pt-1">
          <div className={cn("rounded-2xl px-3 py-2 ring-1", toxic ? "bg-[#e04a3a]/12 ring-[#e04a3a]/30" : "bg-white/[0.05] ring-white/10")}>
            <div className="flex items-center gap-2 text-[0.66rem] font-black uppercase tracking-[0.16em] text-cream-100/75">
              Токсичность
              <span className={cn("ml-auto tabular-nums", toxic ? "text-[#ffb59c]" : "text-cream-50")}>
                {Math.round(mushroom.toxicity)}%
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/30" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(mushroom.toxicity)}>
              <div
                className="h-full rounded-full transition-[width] duration-700"
                style={{
                  width: `${Math.max(2, Math.round(mushroom.toxicity))}%`,
                  background: toxic ? "linear-gradient(90deg,#8aa63c,#e04a3a)" : "linear-gradient(90deg,#4f9e5a,#d8a53b)",
                }}
              />
            </div>
          </div>
        </div>
        <div className="relative grid grid-cols-2 gap-2.5 px-5 pb-3 pt-2.5 sm:grid-cols-4">
          <StatMeter icon={Heart} label="Здоровье" value={mushroom.health} tone="health" />
          <StatMeter icon={Dna} label="Рост SCOBY" value={mushroom.growth} tone="growth" display={`${Math.round(mushroom.growth)}%`} />
          <StatMeter icon={Sparkles} label="Настроение" value={mushroom.happiness} tone="happy" />
          <StatMeter icon={Candy} label="Брожение" value={mushroom.fermentation} tone="ferment" />
        </div>

        <div className="relative flex flex-wrap items-center justify-center gap-2 px-5 pb-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-[0.7rem] font-extrabold text-cream-100/80 ring-1 ring-white/10">
            <Candy size={13} className="text-[#ffb3c8]" /> Сахар: {mushroom.sugarGrams} г
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.7rem] font-extrabold ring-1",
              jar.danger
                ? "bg-[#e04a3a]/15 text-[#ffb59c] ring-[#e04a3a]/35"
                : "bg-white/[0.07] text-cream-100/80 ring-white/10",
            )}
            title={jar.hint}
          >
            <CupSoda size={13} className="text-tea-200" /> {formatMl(jar.ml)} / 3 л
            <span className="ml-1 inline-flex h-1.5 w-12 overflow-hidden rounded-full bg-black/40" aria-hidden>
              <span
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(3, jar.pct)}%`,
                  background: jar.zone === "overflow" ? "#e04a3a" : jar.danger ? "#e0a83c" : "linear-gradient(90deg,#a9e06b,#e0b355)",
                }}
              />
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
