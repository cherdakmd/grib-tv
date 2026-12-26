import { cn, normalizeLook } from "@/lib/game";
import NeonTank from "./mushroom/NeonTank";
import PixelTank from "./mushroom/PixelTank";
import RealTank from "./mushroom/RealTank";
import WatercolorTank from "./mushroom/WatercolorTank";
import ToonTank from "./mushroom/ToonTank";
import CosmeticLayer from "./CosmeticLayer";
import type { TankProps } from "./mushroom/types";

export type { TankProps };

// ===========================================================================
// MushroomTank — единая точка входа для всех мест, где рисуется банка с грибом
// (симулятор, коллекция, редактор, логин и оверлей). Стиль берётся из look.art:
//   real  — объёмная сцена со стеклом, светом и анимациями (по умолчанию);
//   toon  — прежняя рисованная версия с толстым контуром;
//   pixel — 8-битная сетка с дизерингом и steps-анимациями;
//   neon  — тёмный корпус с неоновыми трубками и сканлайном;
//   watercolor — акварельный этюд на бумаге (пятый стиль, 1.9.0).
//
// Рост: сцена перерисовывается целиком при смене стадии (key={stage}), поэтому
// CSS-анимация «tank-enter» проигрывается заново — гриб как будто на глазах
// переходит на новый этап: мягко проявляется и «оседает» в банке.
// ===========================================================================

export default function MushroomTank(props: TankProps) {
  const art = normalizeLook(props.look).art;
  const stage = (props as { stage?: string }).stage ?? "mature";
  // Чем младше стадия, тем заметнее «проявление»; у споры — своя, более долгая.
  const enterClass = cn("tank-enter", `tank-enter-${stage}`, props.className);
  const shared = { ...props, className: enterClass };

  const tank =
    art === "toon" ? (
      <ToonTank {...shared} />
    ) : art === "pixel" ? (
      <PixelTank {...shared} />
    ) : art === "neon" ? (
      <NeonTank {...shared} />
    ) : art === "watercolor" ? (
      <WatercolorTank {...shared} />
    ) : (
      <RealTank {...shared} />
    );

  // Косметика коллекции (шляпки, наряды, стёкла) — отдельный слой поверх
  // банки в той же системе координат, поэтому работает со всеми стилями.
  const dead = Boolean((props as { dead?: boolean }).dead);

  // key на обёртке перезапускает анимацию появления при смене стадии роста.
  return (
    <span key={stage} className={cn("relative block w-full", dead && "saturate-[0.35]")}>
      {tank}
      <CosmeticLayer look={props.look} className={cn(dead && "opacity-70")} />
    </span>
  );
}
