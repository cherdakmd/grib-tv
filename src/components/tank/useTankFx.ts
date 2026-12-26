"use client";

import { useEffect, useRef, useState } from "react";
import type { EventDTO } from "@/lib/game";
import type { TankFxEvent } from "./fx-kinds";

/**
 * Следит за журналом эфира и выдаёт банке «событие для анимации», когда в нём
 * появляется новая запись (свои клики, чат Twitch, донаты). Первая загрузка
 * истории анимацию не запускает.
 */
export function useTankFx(events: EventDTO[] | undefined): TankFxEvent | null {
  const [fx, setFx] = useState<TankFxEvent | null>(null);
  const seen = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!events || events.length === 0) return;
    const newest = events.reduce((a, b) => (+new Date(b.createdAt) > +new Date(a.createdAt) ? b : a));
    if (seen.current === undefined) {
      seen.current = newest.id;
      return;
    }
    if (seen.current === newest.id) return;
    seen.current = newest.id;
    setFx({ code: newest.effectCode, amount: newest.amount ?? null, nonce: Date.now() });
  }, [events]);

  return fx;
}
