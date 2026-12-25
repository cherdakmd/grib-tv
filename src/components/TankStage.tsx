import { Candy, CupSoda, Dna, Eye, Heart, Sparkles } from "lucide-react";
import { cn, formatNumber, stageMeta, TEA_TYPES, type EventDTO, type MushroomDTO } from "@/lib/game";
import MushroomTank from "./MushroomTank";
import StatMeter from "./StatMeter";
import { DonationAlertsMark, TwitchIcon } from "./BrandIcons";

export type Floater = { id: number; text: string; tone: "good" | "bad" | "info"; left: number };

export default function TankStage({
  mushroom,
  channel,
  viewers,
  floaters,
  banner,
}: {
  mushroom: MushroomDTO;
  channel: string;
  viewers: number;
  floaters: Floater[];
  banner: EventDTO | null;
}) {
  const stage = stageMeta(mushroom.stage);
  return (
    <div className="relative overflow-hidden rounded-[2rem] border border-tea-950/60 shadow-[0_40px_90px_-40px_rgba(36,18,6,0.85)]">
      {/* dark theater background */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#43290f] via-[#2c1908] to-[#180c04]" />
      <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-tea-400/25 blur-3xl" />
      <div className="absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-twitch/20 blur-3xl" />
      <div className="absolute left-1/2 top-1/3 h-72 w-72 -translate-x-1/2 rounded-full bg-amber-300/10 blur-3xl" />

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
          <p className="mt-1.5 text-[0.68rem] font-extrabold uppercase tracking-[0.22em] text-tea-200/85">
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
          <MushroomTank
            name={mushroom.name}
            teaType={mushroom.teaType}
            liquidColor={mushroom.liquidColor}
            growth={mushroom.growth}
            happiness={mushroom.happiness}
            stage={mushroom.stage}
            mutation={mushroom.mutation}
            look={mushroom}
            className="h-auto w-full drop-shadow-[0_30px_40px_rgba(0,0,0,0.45)]"
          />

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
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-donate-deep via-donate to-[#ff8a5c] p-[1.5px] shadow-[0_24px_60px_-18px_rgba(255,90,44,0.85)]">
                <div className="flex items-center gap-3 rounded-2xl bg-[#2a1206]/92 px-3.5 py-2.5 backdrop-blur">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-donate/20">
                    <DonationAlertsMark size={26} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.58rem] font-black uppercase tracking-[0.22em] text-[#ffb59c]">
                      DonationAlerts · {banner.effectLabel}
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
                  <Sparkles size={18} className="shrink-0 text-[#ffd166]" />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* vitals */}
        <div className="relative grid grid-cols-2 gap-2.5 px-5 pb-3 pt-1 sm:grid-cols-4">
          <StatMeter icon={Heart} label="Здоровье" value={mushroom.health} tone="health" />
          <StatMeter icon={Dna} label="Рост SCOBY" value={mushroom.growth} tone="growth" display={`${Math.round(mushroom.growth)}%`} />
          <StatMeter icon={Sparkles} label="Настроение" value={mushroom.happiness} tone="happy" />
          <StatMeter icon={Candy} label="Брожение" value={mushroom.fermentation} tone="ferment" />
        </div>

        <div className="relative flex flex-wrap items-center justify-center gap-2 px-5 pb-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-[0.7rem] font-extrabold text-cream-100/80 ring-1 ring-white/10">
            <Candy size={13} className="text-[#ffb3c8]" /> Сахар: {mushroom.sugarGrams} г
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1.5 text-[0.7rem] font-extrabold text-cream-100/80 ring-1 ring-white/10">
            <CupSoda size={13} className="text-tea-200" /> Объём: {mushroom.volumeMl} мл
          </span>
        </div>
      </div>
    </div>
  );
}
