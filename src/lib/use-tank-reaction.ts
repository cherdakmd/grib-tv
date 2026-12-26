"use client";

import { useEffect, useRef, useState } from "react";
import { tankReactionFor, type TankReaction } from "./reactions";

// ===========================================================================
// use-tank-reaction.ts — «последняя вспышка банки».
//
// Следим за верхушкой журнала событий: как только появляется новое событие с
// id, отличным от предыдущего, показываем реакцию. Первое событие при загрузке
// страницы игнорируем (иначе при открытии пульта сразу что-то взрывалось бы).
// ===========================================================================

export type ReactionState = { id: string; reaction: TankReaction };

export function useTankReaction(
  events: Array<{ id: string; effectCode?: string | null; source?: string | null; amount?: number | null }> | undefined,
): ReactionState | null {
  const lastId = useRef<string | null>(null);
  const [state, setState] = useState<ReactionState | null>(null);

  useEffect(() => {
    if (!events || events.length === 0) return;
    const top = events[0];
    if (lastId.current === null) {
      lastId.current = top.id;
      return;
    }
    if (lastId.current === top.id) return;
    lastId.current = top.id;

    const reaction = tankReactionFor(top);
    if (!reaction) return;
    setState({ id: top.id, reaction });
    const timer = setTimeout(() => {
      setState((s) => (s && s.id === top.id ? null : s));
    }, reaction.ms + 250);
    return () => clearTimeout(timer);
  }, [events]);

  return state;
}
