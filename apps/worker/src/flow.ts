// Pemrosesan lanjutan setelah masukan tersimpan (dijalankan lewat waitUntil, tidak menahan respons pelanggan):
// analisis AI -> simpan -> notifikasi Telegram sesuai preferensi.
import type { Db } from "@ripiw/db";
import { analyzeFeedback } from "./ai";
import { getFeedbackDetail, saveAnalysis } from "./data/inbox";
import { notifyNewFeedback } from "./notify";
import type { Bindings, Unit } from "./env";

export async function processNewFeedback(env: Bindings, db: Db, unit: Unit, id: string, input: { message: string; category: string | null }) {
  try {
    const a = await analyzeFeedback(env, input);
    if (a) await saveAnalysis(db, id, a, !!input.category);
    const urgent = a?.priority === "tinggi";
    if (!unit.tgChatId || !(unit.notifyAll || (unit.notifyHigh && urgent))) return;
    const f = await getFeedbackDetail(db, id);
    if (f) await notifyNewFeedback(env, db, unit, f);
  } catch (err) {
    console.error("processNewFeedback gagal", err);
  }
}
