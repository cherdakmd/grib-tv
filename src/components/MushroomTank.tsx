import { normalizeLook } from "@/lib/game";
import NeonTank from "./mushroom/NeonTank";
import PixelTank from "./mushroom/PixelTank";
import RealTank from "./mushroom/RealTank";
import ToonTank from "./mushroom/ToonTank";
import type { TankProps } from "./mushroom/types";

export type { TankProps };

// ===========================================================================
// MushroomTank — единая точка входа для всех мест, где рисуется банка с грибом
// (симулятор, коллекция, редактор, логин и оверлей). Стиль берётся из look.art:
//   real  — объёмная сцена со стеклом, светом и анимациями (по умолчанию);
//   toon  — прежняя рисованная версия с толстым контуром;
//   pixel — 8-битная сетка с дизерингом и steps-анимациями;
//   neon  — тёмный корпус с неоновыми трубками и сканлайном.
// ===========================================================================

export default function MushroomTank(props: TankProps) {
  const art = normalizeLook(props.look).art;
  if (art === "toon") return <ToonTank {...props} />;
  if (art === "pixel") return <PixelTank {...props} />;
  if (art === "neon") return <NeonTank {...props} />;
  return <RealTank {...props} />;
}
