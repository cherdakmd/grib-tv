// ===========================================================================
// overlay-bus.ts — мгновенные уведомления для OBS-оверлея (Server-Sent Events).
//
// Зачем: OBS держит источник «Браузер» открытым часами. Раньше оверлей сверял
// активную сцену раз в 10 секунд, и правка из редактора доезжала до эфира с
// задержкой. Теперь редактор/настройки дёргают publishOverlayUpdate(), а
// /api/overlay/stream сразу пушит событие всем открытым оверлеям — сцена,
// звук и голос меняются в OBS мгновенно. Опрос раз в 10 секунд остаётся
// запасным путём (и для старых сборок).
//
// Шина живёт в памяти процесса: у standalone-сервера и десктоп-приложения он
// один. Храним в globalThis, чтобы горячая перезагрузка Next.js не плодила
// копии множества подписчиков.
// ===========================================================================

export type OverlayUpdateKind = "scene" | "settings" | "preset";

type Listener = (kind: OverlayUpdateKind) => void;

type Bus = { listeners: Set<Listener> };

const globalBus = globalThis as unknown as { __gribOverlayBus?: Bus };

function bus(): Bus {
  if (!globalBus.__gribOverlayBus) globalBus.__gribOverlayBus = { listeners: new Set<Listener>() };
  return globalBus.__gribOverlayBus;
}

/** Подписаться на изменения оверлея. Возвращает функцию отписки. */
export function subscribeOverlay(listener: Listener): () => void {
  const set = bus().listeners;
  set.add(listener);
  return () => {
    set.delete(listener);
  };
}

/** Сообщить всем оверлеям, что сцену/настройки/пресет сохранили. */
export function publishOverlayUpdate(kind: OverlayUpdateKind = "scene"): void {
  for (const listener of [...bus().listeners]) {
    try {
      listener(kind);
    } catch {
      /* один упавший оверлей не должен ломать остальные */
    }
  }
}

/** Сколько оверлеев сейчас слушают поток (для диагностики и тестов). */
export function overlaySubscriberCount(): number {
  return bus().listeners.size;
}
