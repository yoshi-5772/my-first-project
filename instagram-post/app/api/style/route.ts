import { NextRequest, NextResponse } from "next/server";
import { getStyleProfile, saveStyleProfile } from "@/lib/styleProfile";
import { parseStyleEdit } from "@/lib/styleProfileModel";

// 過去の投稿から学んだ書き方の取得と、お店の人による手直しの保存。
// middleware.tsのPUBLIC_PATHSに入れていないので、ログインした人だけが使える

export async function GET() {
  try {
    const profile = await getStyleProfile();
    return NextResponse.json({ profile });
  } catch (err) {
    console.error("[style] get failed", err);
    return NextResponse.json({ error: "load_failed" }, { status: 502 });
  }
}

export async function PUT(req: NextRequest) {
  const edit = parseStyleEdit(await req.json().catch(() => null));
  if (!edit) {
    return NextResponse.json({ error: "invalid_style" }, { status: 400 });
  }
  try {
    const current = await getStyleProfile();
    if (!current) {
      return NextResponse.json({ error: "not_analyzed" }, { status: 404 });
    }
    const profile = { ...current, ...edit, updatedAt: new Date().toISOString() };
    await saveStyleProfile(profile);
    return NextResponse.json({ profile });
  } catch (err) {
    console.error("[style] save failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 502 });
  }
}
