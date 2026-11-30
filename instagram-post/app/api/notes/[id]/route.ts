import { NextRequest, NextResponse } from "next/server";
import { parseNoteInput } from "@/lib/storeNoteModel";
import { getStoreNotes, saveStoreNotes } from "@/lib/storeNotes";

// お店メモ1件の更新と削除

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const input = parseNoteInput(await req.json().catch(() => null));
  if (!input) {
    return NextResponse.json({ error: "invalid_note" }, { status: 400 });
  }
  try {
    const notes = await getStoreNotes();
    const index = notes.findIndex((n) => n.id === id);
    if (index === -1) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    const note = { ...input, id, updatedAt: new Date().toISOString() };
    const next = [...notes];
    next[index] = note;
    await saveStoreNotes(next);
    return NextResponse.json({ note });
  } catch (err) {
    console.error("[notes] update failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 502 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const notes = await getStoreNotes();
    if (!notes.some((n) => n.id === id)) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    await saveStoreNotes(notes.filter((n) => n.id !== id));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[notes] delete failed", err);
    return NextResponse.json({ error: "delete_failed" }, { status: 502 });
  }
}
