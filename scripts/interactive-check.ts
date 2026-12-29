#!/usr/bin/env tsx
// ===========================================================================
// interactive-check.ts — проверка интерактива без браузера и без внешних служб.
//
// Поднимает временную встроенную PGlite и гоняет живой конвейер applyInfluence:
//   • новичок получает личное приветствие («Аня, добро пожаловать в банку!»);
//   • знакомый без повода — без приветствия;
//   • 5 забот делают зрителя главным любимцем и меняют приветствие;
//   • вернувшийся после паузы слышит «С возвращением»;
//   • пакости (toxin) не приветствуются и пишутся в harm;
//   • правила personalGreetingFor (выключенная память, аноним, toxin, стабильность);
//   • подсказка ИИ знает зрителя (топ/новичок/любимец в болтовне);
//   • шина оверлея доставляет события и отписывается.
//
// Запуск: npm run interactive:check (или npx tsx scripts/interactive-check.ts).
// ===========================================================================
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.GRIB_DATA_DIR = mkdtempSync(join(tmpdir(), "grib-feat-"));
delete process.env.DATABASE_URL;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("../src/db");
  const { petMemory } = await import("../src/db/schema");
  const { applyInfluence, getActiveMushroomRow } = await import("../src/lib/server");
  const { viewerMemoryOf, topFriends } = await import("../src/lib/memory");
  const { personalGreetingFor } = await import("../src/lib/game");
  const { aiUserPrompt } = await import("../src/lib/ai");
  const { subscribeOverlay, publishOverlayUpdate } = await import("../src/lib/overlay-bus");

  const row = await getActiveMushroomRow();
  if (!row) throw new Error("no mushroom");

  // 1. Новичок получает личное приветствие.
  const r1 = await applyInfluence({ source: "web", effectCode: "pet", actorName: "Аня", message: "" });
  const e1 = r1.body.event as any;
  check("новичок: приветствие есть", typeof e1?.greeting === "string" && e1.greeting.includes("Аня"), e1?.greeting ?? "null");
  check("реакция начинается с приветствия", typeof e1?.reaction === "string" && e1.reaction.startsWith(e1.greeting));
  await sleep(250);

  // 2. Знакомый без повода (не топ, не возвращение) — без приветствия.
  const r2 = await applyInfluence({ source: "web", effectCode: "talk", actorName: "Аня", message: "" });
  check("знакомый без повода: приветствия нет", (r2.body.event as any)?.greeting === null);
  await sleep(250);

  // 3. Копим заботы — Аня становится главным любимцем.
  for (const code of ["feed_tea", "sing", "wash"]) {
    await applyInfluence({ source: "web", effectCode: code, actorName: "Аня", message: "" });
    await sleep(250);
  }
  const vm = await viewerMemoryOf(row.id, "Аня");
  check("память: 5 забот, топ-1", vm.kindness === 5 && vm.isTopFriend && vm.friendRank === 1, JSON.stringify({ k: vm.kindness, top: vm.isTopFriend, rank: vm.friendRank }));
  const top = await topFriends(row.id, 3);
  check("топ нянек содержит Аню", top[0]?.actorName === "Аня");
  const r3 = await applyInfluence({ source: "web", effectCode: "play", actorName: "Аня", message: "" });
  const g3 = (r3.body.event as any)?.greeting as string | null;
  check("главный любимец: особое приветствие", Boolean(g3 && /главная нянька|лучше всех|любимый зритель|лучшему зрителю/.test(g3)), g3 ?? "null");

  // 4. Возвращение после паузы.
  await sleep(250);
  const r4 = await applyInfluence({ source: "web", effectCode: "pet", actorName: "Борис", message: "" });
  const e4 = r4.body.event as any;
  check("Борис — новичок", Boolean(e4?.greeting?.includes("Борис")), e4?.greeting ?? "null");
  await sleep(250);
  await db
    .update(petMemory)
    .set({ lastEventAt: new Date(Date.now() - 10 * 3600_000) })
    .where(eq(petMemory.actorKey, "борис"));
  const vmB = await viewerMemoryOf(row.id, "Борис");
  check("Борис: вернувшийся после 10 ч", vmB.isReturning && vmB.hoursAway !== null && vmB.hoursAway >= 9.9, `hoursAway=${vmB.hoursAway}`);
  const r5 = await applyInfluence({ source: "web", effectCode: "sing", actorName: "Борис", message: "" });
  const g5 = (r5.body.event as any)?.greeting as string | null;
  check("вернувшийся: приветствие «с возвращением»", Boolean(g5 && /возвращением|вернулся|скучал|грустила/i.test(g5)), g5 ?? "null");

  // 5. Пакости: приветствия нет, harm растёт.
  const r6 = await applyInfluence({ source: "donation_alerts", amount: 5000, actorName: "Вредный", message: "", effectCode: "toxin" });
  check("пакость: без приветствия", (r6.body.event as any)?.greeting === null);
  await sleep(250);
  const vmT = await viewerMemoryOf(row.id, "Вредный");
  check("пакость записана в harm", vmT.harm >= 2, `harm=${vmT.harm}`);

  // 6. Правила приветствий (чистая функция).
  const baseViewer = { known: false, isNew: true, isReturning: false, isTopFriend: false, friendRank: null, kindness: 0, harm: 0 };
  const s = { memory: true, greetNew: true, greetReturning: true, greetTopFriend: true };
  check("greeting: выключенная память молчит", personalGreetingFor({ actor: "Аня", code: "pet", viewer: baseViewer, settings: { ...s, memory: false } }) === null);
  check("greeting: аноним молчит", personalGreetingFor({ actor: "Аноним", code: "pet", viewer: baseViewer, settings: s }) === null);
  check("greeting: toxin молчит", personalGreetingFor({ actor: "Аня", code: "toxin", viewer: baseViewer, settings: s }) === null);
  check("greeting: greetNew=false молчит", personalGreetingFor({ actor: "Аня", code: "pet", viewer: baseViewer, settings: { ...s, greetNew: false } }) === null);
  check("greeting: стабильно для одного ника", personalGreetingFor({ actor: "Аня", code: "pet", viewer: baseViewer, settings: s }) === personalGreetingFor({ actor: "Аня", code: "pet", viewer: baseViewer, settings: s }));

  // 7. ИИ-подсказка знает зрителя.
  const prompt = aiUserPrompt({ kind: "event", code: "pet", label: "Погладили", name: "Аня", viewerKind: "top", viewerKindness: 7 });
  check("ИИ-подсказка: топ-зритель по имени", prompt.includes("Аня") && prompt.includes("преданный") && prompt.includes("7"), prompt.slice(0, 120));
  const promptNew = aiUserPrompt({ kind: "event", code: "pet", label: "Погладили", name: "Новенький", viewerKind: "new" });
  check("ИИ-подсказка: новичок — поздороваться", promptNew.includes("впервые") && promptNew.includes("поздоровайся"));
  const promptChatter = aiUserPrompt({ kind: "chatter", mood: "calm", topFriend: "Аня" });
  check("ИИ-подсказка: болтовня помнит любимца", promptChatter.includes("Аня"));

  // 8. Шина оверлея.
  let got = 0;
  const off = subscribeOverlay(() => { got += 1; });
  publishOverlayUpdate("scene");
  publishOverlayUpdate("settings");
  off();
  publishOverlayUpdate("scene");
  check("шина оверлея: подписчик получил 2 события и отписался", got === 2, `got=${got}`);

  console.log(failed === 0 ? "\nALL OK" : `\nFAILED: ${failed}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
