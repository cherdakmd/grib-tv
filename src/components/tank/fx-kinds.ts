// Какие визуальные эффекты показывает банка в ответ на коды действий.

export type FxKind =
  | "pour"
  | "sugar"
  | "feast"
  | "love"
  | "voice"
  | "song"
  | "shake"
  | "wash"
  | "heal"
  | "sleep"
  | "wake"
  | "play"
  | "mutate"
  | "toxin"
  | "boost";

export type TankFxEvent = { code: string; nonce: number; amount?: number | null };

export function fxKindFor(code: string): FxKind {
  switch (code) {
    case "feed_tea":
      return "pour";
    case "add_sugar":
      return "sugar";
    case "big_feed":
    case "super_feed":
    case "feast_combo":
      return "feast";
    case "pet":
    case "soothe":
      return "love";
    case "talk":
      return "voice";
    case "sing":
      return "song";
    case "shake":
      return "shake";
    case "wash":
      return "wash";
    case "heal":
    case "restore":
      return "heal";
    case "sleep":
      return "sleep";
    case "wake":
      return "wake";
    case "play":
      return "play";
    case "mythic_mutate":
      return "mutate";
    case "toxin":
      return "toxin";
    default:
      return "boost";
  }
}
