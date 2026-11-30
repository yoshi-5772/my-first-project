import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { parseNoteInput } from "@/lib/storeNoteModel";
import { getStoreNotes, saveStoreNotes } from "@/lib/storeNotes";

// お店メモの一覧取得と追加。middleware.tsのPUBLIC_PATHSに入れていないので、ログインした人だけが使える

export async function GET() {
  try {
    const notes = await getStoreNotes();
    return NextResponse.json({ notes });
  } catch (err) {
    console.error("[notes] list failed", err);
    return NextResponse.json({ error: "list_failed" }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const input = parseNoteInput(await req.json().catch(() => null));
  if (!input) {
    return NextResponse.json({ error: "invalid_note" }, { status: 400 });
  }
  try {
    const notes = await getStoreNotes();
    const note = { ...input, id: randomUUID(), updatedAt: new Date().toISOString() };
    await saveStoreNotes([note, ...notes]);
    return NextResponse.json({ note });
  } catch (err) {
    console.error("[notes] create failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 502 });
  }
}
