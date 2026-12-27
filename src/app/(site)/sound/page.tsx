import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Volume2 } from "lucide-react";
import { getSettingsRow, toSettingsDTO } from "@/lib/server";
import { DEFAULT_SOUND } from "@/lib/sound";
import { DEFAULT_SPEECH } from "@/lib/speech";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mushrooms } from "@/db/schema";
import { DEFAULT_OVERLAY, overlayQuery } from "@/lib/overlay";
import SoundStudio from "@/components/SoundStudio";

export const metadata: Metadata = { title: "Студия звука" };
export const dynamic = "force-dynamic";

export default async function SoundPage() {
  let sound = DEFAULT_SOUND;
  let speech = DEFAULT_SPEECH;
  let replica = "replica-classic";
  try {
    const settings = toSettingsDTO(await getSettingsRow());
    sound = settings.sound;
    speech = settings.speech;
    const active = await db.query.mushrooms.findFirst({ where: eq(mushrooms.isActive, true) });
    if (active?.replica) replica = active.replica;
  } catch {
    /* без базы студия покажет дефолты */
  }

  // Готовая ссылка для OBS: звук включён, остальное — по умолчанию.
  const query = overlayQuery({ ...DEFAULT_OVERLAY, sound: true });
  const overlayHref = `/overlay?${query}`;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-[0.82rem] font-black text-tea-700 transition hover:gap-2.5 hover:text-tea-600"
      >
        <ArrowLeft size={16} strokeWidth={2.8} /> К симулятору
      </Link>

      <p className="mt-4 font-display text-[0.7rem] font-black uppercase tracking-[0.28em] text-tea-500">
        Пульт · Оверлей · OBS
      </p>
      <h1 className="mt-2 flex items-center gap-3 font-display text-3xl font-black leading-tight text-tea-950 sm:text-5xl">
        <Volume2 className="shrink-0 text-tea-600" size={30} /> Студия звука
      </h1>
      <p className="mt-3 max-w-2xl text-[0.92rem] font-semibold leading-relaxed text-tea-900/60">
        Банка звучит: чай наливается, донат звенит, стадия объявляется фанфарой — и всё это можно переозвучить
        по-своему: любому событию назначается любой сигнал или тишина. Все сигналы синтезируются в браузере, поэтому
        приложение не тянет медиафайлы и работает без интернета. Здесь же включается голос гриба: он говорит фразы
        событий и свою реплику из гардероба.
      </p>

      <div className="mt-6">
        <SoundStudio initial={sound} overlayHref={overlayHref} speech={speech} replica={replica} withVoice />
      </div>
    </div>
  );
}
