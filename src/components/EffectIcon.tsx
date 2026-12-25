import {
  Candy,
  Crown,
  CupSoda,
  Droplets,
  FlaskConical,
  Gift,
  HandHeart,
  HeartHandshake,
  Leaf,
  MessagesSquare,
  Moon,
  Music,
  Sparkles,
  Star,
  Sun,
  Vibrate,
  Zap,
  type LucideProps,
} from "lucide-react";

const ICON_MAP = {
  CupSoda,
  Candy,
  HandHeart,
  MessagesSquare,
  Music,
  Vibrate,
  HeartHandshake,
  Gift,
  Crown,
  Sparkles,
  Droplets,
  Sun,
  Moon,
  Star,
  Zap,
  Leaf,
  FlaskConical,
} as const;

export const ICON_CHOICES = Object.keys(ICON_MAP);

export type EffectIconName = keyof typeof ICON_MAP;

export default function EffectIcon({ name, ...props }: { name: string } & LucideProps) {
  const Cmp = ICON_MAP[name as EffectIconName] ?? Sparkles;
  return <Cmp {...props} />;
}
