import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Settings2 } from "lucide-react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mushrooms, users } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { getSettingsRow, toSettingsDTO } from "@/lib/server";
import { DEFAULT_SOUND } from "@/lib/sound";
import { DEFAULT_SPEECH } from "@/lib/speech";
import { memoryBoard } from "@/lib/memory";
import SettingsHub from "@/components/SettingsHub";
import type { MemoryFriend } from "@/components/InteractivityCard";

export const metadata: Metadata = { title: "Настройки" };
export const dynamic = "force-dynamic";

// ===========================================================================
// /settings — единая точка настроек: звук, голос и реплики, оверлей, интеграции,
// питомец, данные и аккаунт. Слева разделы, справа подпункты в спойлерах.
// ===========================================================================

export default async function SettingsPage() {
  const session = await getSession();

  let sound = DEFAULT_SOUND;
  let speech = DEFAULT_SPEECH;
  let replica = "replica-classic";
  let plan = "free";
  // Память питомца о зрителях — для раздела «Интерактив и память».
  let friends: MemoryFriend[] = [];
  let memoryTotal = 0;
  let mushroomId: string | null = null;
  let mushroomName = "гриб";
  try {
    const settings = toSettingsDTO(await getSettingsRow());
    sound = settings.sound;
    speech = settings.speech;
    const active =
      (await db.query.mushrooms.findFirst({ where: eq(mushrooms.isActive, true) })) ??
      (await db.query.mushrooms.findFirst({ orderBy: (m, { asc }) => asc(m.createdAt) }));
    if (active?.replica) replica = active.replica;
    if (active) {
      mushroomId = active.id;
      mushroomName = active.name;
      const board = await memoryBoard(active.id, 5);
      friends = board.friends.map((f) => ({
        actorName: f.actorName,
        kindness: f.kindness,
        harm: f.harm,
        lastEventAt: f.lastEventAt,
      }));
      memoryTotal = board.totals.tracked;
    }
    if (session) {
      const row = await db.query.users.findFirst({ where: eq(users.id, session.id) });
      plan = row?.plan ?? "free";
    }
  } catch {
    /* без базы страница покажет дефолты */
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <Link href="/" className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600">
        <ArrowLeft size={16} strokeWidth={2.8} /> К симулятору
      </Link>

      <p className="mt-4 font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
        Звук · Голос · Интерактив · Оверлей · Интеграции · Данные
      </p>
      <h1 className="mt-2 flex items-center gap-3 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">
        <Settings2 className="shrink-0 text-tea-600" size={30} /> Настройки
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Всё в одном месте и по разделам: звук, голос и реплики, интерактив и память, оверлей, интеграции, питомец, данные
        и аккаунт. Каждый подпункт — спойлер: раскройте только то, что нужно, остальное не мешает.
      </p>

      <div className="mt-6">
        <SettingsHub
          sound={sound}
          speech={speech}
          replica={replica}
          authed={Boolean(session)}
          userLabel={session ? session.displayName || session.username : null}
          plan={plan}
          friends={friends}
          memoryTotal={memoryTotal}
          mushroomId={mushroomId}
          mushroomName={mushroomName}
        />
      </div>
    </div>
  );
}
