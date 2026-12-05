// Pemrosesan lanjutan setelah masukan tersimpan (dijalankan lewat waitUntil, tidak menahan respons pelanggan):
// analisis AI -> simpan -> notifikasi Telegram sesuai preferensi.
import type { Db } from "@ripiw/db";
import { PLAN_LIMITS, planOf } from "@ripiw/shared";
import { analyzeFeedback } from "./ai";
import { getFeedbackDetail, saveAnalysis } from "./data/inbox";
import { aiAllowed, meterFor } from "./data/usage";
import { notifyNewFeedback } from "./notify";
import type { Bindings, Unit } from "./env";

export async function processNewFeedback(env: Bindings, db: Db, unit: Unit, id: string, input: { message: string; category: string | null }) {
  try {
    // Kuota analisis AI per bulan mengikuti paket. Masukan tetap tersimpan dan terlihat walau tidak dianalisis.
    const a = (await aiAllowed(db, unit)) ? await analyzeFeedback(env, input, meterFor(db, unit.id, "feedback")) : null;
    if (a) await saveAnalysis(db, id, a, !!input.category);
    const urgent = a?.priority === "tinggi";
    const all = unit.notifyAll && PLAN_LIMITS[planOf(unit)].notifyAll; // "semua masukan" khusus Pro
    if (!unit.tgChatId || !(all || (unit.notifyHigh && urgent))) return;
    const f = await getFeedbackDetail(db, id);
    if (f) await notifyNewFeedback(env, db, unit, f);
  } catch (err) {
    console.error("processNewFeedback gagal", err);
  }
}
