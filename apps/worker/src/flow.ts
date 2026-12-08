// Pemrosesan lanjutan setelah masukan tersimpan (dijalankan lewat waitUntil, tidak menahan respons pelanggan):
// analisis AI -> simpan -> notifikasi Telegram sesuai preferensi.
import type { Db } from "@ripiw/db";
import { planOf, shouldNotifyFeedback } from "@ripiw/shared";
import { analyzeFeedback } from "./ai";
import { getFeedbackDetail, saveAnalysis } from "./data/inbox";
import { aiAllowed, meterFor } from "./data/usage";
import { notifyNewFeedback } from "./notify";
import type { Bindings, Unit } from "./env";

export async function processNewFeedback(env: Bindings, db: Db, unit: Unit, id: string, input: { message: string; category: string | null }) {
  try {
    // Basic tidak memakai AI (kuota 0); Plus dibatasi kuota per bulan. Masukan tetap tersimpan dan terlihat walau tidak dianalisis.
    const plan = planOf(unit);
    const withinQuota = await aiAllowed(db, unit);
    const a = withinQuota ? await analyzeFeedback(env, input, meterFor(db, unit.id, "feedback")) : null;
    if (a) await saveAnalysis(db, id, a, !!input.category);
    const send = shouldNotifyFeedback({
      plan, notifyAll: unit.notifyAll, notifySevere: unit.notifySevere, analyzed: !!a, priority: a?.priority ?? null,
    });
    if (!unit.tgChatId || !send) return;
    const f = await getFeedbackDetail(db, id);
    if (f) await notifyNewFeedback(env, db, unit, f, { unanalyzed: !a && plan === "plus" });
  } catch (err) {
    console.error("processNewFeedback gagal", err);
  }
}
