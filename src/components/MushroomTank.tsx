import { normalizeLook } from "@/lib/game";
import RealTank from "./mushroom/RealTank";
import ToonTank from "./mushroom/ToonTank";
import type { TankProps } from "./mushroom/types";

export type { TankProps };

// ===========================================================================
// MushroomTank — единая точка входа для всех мест, где рисуется банка с грибом
// (симулятор, коллекция, редактор, логин и оверлей). Стиль берётся из look.art:
//   real — объёмная сцена со стеклом, светом и анимациями (по умолчанию);
//   toon — прежняя рисованная версия с толстым контуром.
// ===========================================================================

export default function MushroomTank(props: TankProps) {
  const art = normalizeLook(props.look).art;
  return art === "toon" ? <ToonTank {...props} /> : <RealTank {...props} />;
}
