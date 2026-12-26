import type { MushroomLook } from "@/lib/game";

/** Общие пропсы для всех отрисовок банки: мультяшной и реалистичной. */
export type TankProps = {
  name: string;
  teaType: string;
  liquidColor: string;
  growth: number;
  happiness: number;
  stage: string;
  mutation: number;
  look?: Partial<MushroomLook> | null;
  className?: string;
  /** Тамагочи-слой: уровень чая, чистота, сон, вылупление. */
  volumeMl?: number;
  cleanliness?: number;
  sleeping?: boolean;
  hatchProgress?: number;
  ageDays?: number;
  /** Болезни: mold | sour | dry — рисуем признаки прямо на банке. */
  ailments?: string[];
  /** Гриб засох: сцена гасится, зритель видит, что спасать уже поздно. */
  dead?: boolean;
};
