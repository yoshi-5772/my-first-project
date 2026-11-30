"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import StyleSection from "@/components/StyleSection";
import { DISH_CATEGORIES, DISH_LABELS, type DishCategory } from "@/lib/dish";
import {
  NOTE_CONDITION_MAX,
  NOTE_TEXT_MAX,
  describeNoteCondition,
  type StoreNote,
} from "@/lib/storeNoteModel";

// お店メモ: キャプションに使ってよいお店の情報を、自分で追加・編集する画面

type NoteForm = Omit<StoreNote, "id" | "updatedAt">;

const EMPTY_FORM: NoteForm = {
  text: "",
  dishes: [],
  extraCondition: "",
  always: false,
  until: null,
  enabled: true,
};

function todayJst(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(new Date());
}

export default function NotesPage() {
  const [notes, setNotes] = useState<StoreNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(false);

  // editingId: null=新規追加, string=そのメモを編集中
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<NoteForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    loadNotes();
  }, []);

  async function loadNotes() {
    setLoading(true);
    setListError(false);
    try {
      const res = await fetch("/api/notes");
      if (!res.ok) throw new Error();
      const json = await res.json();
      setNotes(json.notes);
    } catch {
      setListError(true);
    } finally {
      setLoading(false);
    }
  }

  function startEdit(note: StoreNote) {
    setEditingId(note.id);
    setForm({
      text: note.text,
      dishes: note.dishes,
      extraCondition: note.extraCondition,
      always: note.always,
      until: note.until,
      enabled: note.enabled,
    });
    setSaveError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setSaveError(null);
  }

  function toggleDish(dish: DishCategory) {
    setForm((f) => ({
      ...f,
      dishes: f.dishes.includes(dish) ? f.dishes.filter((d) => d !== dish) : [...f.dishes, dish],
    }));
  }

  async function handleSave() {
    if (!form.text.trim()) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch(editingId ? `/api/notes/${editingId}` : "/api/notes", {
        method: editingId ? "PUT" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error();
      // 保存できたらすぐフォームを空にする（一覧の読み直しを待つと、その間に入力した内容が消えるため）
      resetForm();
      // 初期メモを初めて編集したときなど、保存された全体の状態に合わせるため一覧を読み直す
      await loadNotes();
    } catch {
      setSaveError("保存に失敗しました。もう一度お試しください。");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleEnabled(note: StoreNote) {
    const next = { ...note, enabled: !note.enabled };
    setNotes((prev) => prev.map((n) => (n.id === note.id ? next : n)));
    const res = await fetch(`/api/notes/${note.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => null);
    if (!res?.ok) await loadNotes();
  }

  async function handleDelete(id: string) {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setConfirmDeleteId(null);
    const res = await fetch(`/api/notes/${id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) {
      setNotes((prev) => prev.filter((n) => n.id !== id));
      if (editingId === id) resetForm();
    } else {
      await loadNotes();
    }
  }

  const today = todayJst();

  return (
    <main className="min-h-dvh bg-cream pb-16">
      <div className="max-w-md mx-auto px-4 pt-6 space-y-4">
        <div className="flex items-center justify-between px-1">
          <h1 className="text-lg font-bold">お店メモ</h1>
          <Link href="/" className="text-sm font-medium text-accent underline underline-offset-2">
            投稿画面へ
          </Link>
        </div>

        <p className="text-sm text-neutral-600 px-1">
          AIがキャプションを書くときに使ってよい、お店の情報です。新メニューや季節の仕入れ、お知らせなどを
          ここに足すと、次のキャプションから反映されます。いちばん下では、過去の投稿からお店らしい書き方を学ばせることもできます。
        </p>

        <section className="bg-card rounded-2xl shadow-sm p-5 space-y-4">
          <h2 className="text-base font-bold">{editingId ? "メモを編集" : "メモを追加"}</h2>

          <div className="space-y-1">
            <label htmlFor="note-text" className="text-sm font-medium text-neutral-700">
              内容
            </label>
            <textarea
              id="note-text"
              value={form.text}
              maxLength={NOTE_TEXT_MAX}
              onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
              rows={3}
              placeholder="例：12月はジビエの鹿肉ステーキをご用意しています"
              className="w-full text-base rounded-xl border border-neutral-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-neutral-700">どの写真のときに使う？</legend>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={form.dishes.length === 0}
                onClick={() => setForm((f) => ({ ...f, dishes: [] }))}
                className={chipClass(form.dishes.length === 0)}
              >
                どの写真でも
              </button>
              {DISH_CATEGORIES.filter((d) => d !== "other").map((dish) => (
                <button
                  key={dish}
                  type="button"
                  aria-pressed={form.dishes.includes(dish)}
                  onClick={() => toggleDish(dish)}
                  className={chipClass(form.dishes.includes(dish))}
                >
                  {DISH_LABELS[dish]}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={form.extraCondition}
              maxLength={NOTE_CONDITION_MAX}
              onChange={(e) => setForm((f) => ({ ...f, extraCondition: e.target.value }))}
              placeholder="さらに細かい条件（任意）例：ソースが写っているときだけ"
              aria-label="さらに細かい条件（任意）"
              className="w-full text-base rounded-xl border border-neutral-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-neutral-700">どのくらい使う？</legend>
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1">
              {[
                { value: false, label: "ときどき" },
                { value: true, label: "毎回必ず" },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={form.always === opt.value}
                  onClick={() => setForm((f) => ({ ...f, always: opt.value }))}
                  className={`min-h-11 rounded-lg text-sm font-medium ${
                    form.always === opt.value ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-neutral-500">
              {form.always
                ? "条件に合う写真では毎回キャプションに入れます（休業のお知らせなど）"
                : "条件に合う写真で、3〜4回に1回くらい隠し味として触れます"}
            </p>
          </fieldset>

          <div className="space-y-1">
            <label htmlFor="note-until" className="text-sm font-medium text-neutral-700">
              いつまで使う？（任意）
            </label>
            <div className="flex gap-2">
              <input
                id="note-until"
                type="date"
                value={form.until ?? ""}
                min={today}
                onChange={(e) => setForm((f) => ({ ...f, until: e.target.value || null }))}
                className="flex-1 min-h-11 text-base rounded-xl border border-neutral-300 px-4 py-2 focus:outline-none focus:ring-2 focus:ring-accent"
              />
              {form.until && (
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, until: null }))}
                  className="min-h-11 px-4 rounded-xl border border-neutral-300 text-sm"
                >
                  期限なし
                </button>
              )}
            </div>
            <p className="text-xs text-neutral-500">期限を過ぎたメモは自動で使われなくなります</p>
          </div>

          {saveError && (
            <p role="alert" className="text-sm text-danger">
              ⚠ {saveError}
            </p>
          )}

          <div className="flex gap-2">
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-11 px-5 rounded-xl border border-neutral-300 font-medium"
              >
                やめる
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={!form.text.trim() || saving}
              className="flex-1 min-h-11 rounded-xl bg-accent text-white font-bold py-3 disabled:opacity-40"
            >
              {saving ? "保存中..." : editingId ? "変更を保存" : "メモを追加"}
            </button>
          </div>
        </section>

        <section className="bg-card rounded-2xl shadow-sm p-5 space-y-3">
          <h2 className="text-base font-bold">登録済みのメモ</h2>
          {loading && <p className="text-sm text-neutral-500">読み込み中...</p>}
          {listError && (
            <p role="alert" className="text-sm text-danger">
              ⚠ 読み込みに失敗しました。ページを再読み込みしてください。
            </p>
          )}
          {!loading && !listError && notes.length === 0 && (
            <p className="text-sm text-neutral-500">まだメモがありません。</p>
          )}
          <ul className="space-y-3">
            {notes.map((note) => {
              const expired = note.until !== null && note.until < today;
              const inactive = !note.enabled || expired;
              return (
                <li
                  key={note.id}
                  className={`rounded-xl border border-neutral-200 p-3 space-y-2 ${inactive ? "opacity-50" : ""}`}
                >
                  <p className="text-sm text-neutral-900">{note.text}</p>
                  <div className="flex flex-wrap gap-1 text-xs">
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5">{describeNoteCondition(note)}</span>
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5">{note.always ? "毎回必ず" : "ときどき"}</span>
                    {note.until && (
                      <span className={`rounded-full px-2 py-0.5 ${expired ? "bg-danger/10 text-danger" : "bg-neutral-100"}`}>
                        {expired ? "期限切れ" : `${note.until.replace(/-/g, "/")}まで`}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(note)}
                      className="min-h-11 font-medium text-accent underline underline-offset-2"
                    >
                      {note.enabled ? "使わないようにする" : "使うようにする"}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(note)}
                      className="min-h-11 font-medium text-accent underline underline-offset-2"
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(note.id)}
                      className={`min-h-11 ml-auto font-medium underline underline-offset-2 ${
                        confirmDeleteId === note.id ? "text-danger" : "text-neutral-400"
                      }`}
                    >
                      {confirmDeleteId === note.id ? "本当に削除する" : "削除"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <StyleSection />
      </div>
    </main>
  );
}

function chipClass(selected: boolean): string {
  return `min-h-11 px-3 rounded-full border text-sm ${
    selected ? "bg-accent text-white border-accent" : "border-neutral-300 text-neutral-700"
  }`;
}
