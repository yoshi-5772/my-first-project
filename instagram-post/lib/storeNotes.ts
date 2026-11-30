import { getJson, putJson } from "./blobStore";
import type { DishCategory } from "./dish";
import { getJstNow } from "./schedule";
import { parseNoteInput, type StoreNote } from "./storeNoteModel";

export type { StoreNote } from "./storeNoteModel";

// お店メモ: キャプションに使ってよいお店の情報を、お店の人が自分で追加・編集できるようにしたもの。
// 以前はプログラムに直接書いていた（STORE_FACTS）ため、変更のたびに開発作業が必要だった。

const NOTES_PATH = "settings/store-notes.json";

interface StoredNotes {
  notes: StoreNote[];
}

const DEMI = ["hamburg", "stew", "omurice"] as DishCategory[];
const SEEDED_AT = "2026-11-30T00:00:00.000Z";

// まだ一度も保存していないときの初期内容。以前プログラムに書いていたお店の特徴をそのまま移したもの
const DEFAULT_NOTES: StoreNote[] = [
  seed("default-charcoal", "ステーキは炭火で、何度も休ませながらじっくり焼き上げている", ["steak"], "焼いたステーキ肉そのものが写っているときだけ"),
  seed("default-demi-days", "デミグラスソースは自家製で、4〜5日かけてじっくり仕込んでいる", DEMI),
  seed(
    "default-demi-ingredients",
    "デミグラスソースには、すじ肉・香味野菜・屑野菜・肉の切れ端まで無駄にせず使い切り、ブイヨン・トマト・赤ワインを合わせている。スパイスは丁子（クローブ）・ローリエ・黒胡椒",
    DEMI,
  ),
  seed("default-demi-base", "デミグラスソースはさまざまな料理に使う、このお店の味の土台になっている", DEMI),
  // 以前は部位名を列挙していたが、部位名はキーワードで指定したときしか書かない決まりのため外した
  // （部位ごとの知識はキーワード欄に部位名を入れたときに別途使われる）
  seed("default-steak-cuts", "ステーキに使う部位はさまざまで、どの部位を出すかは日によって変わる", ["steak"], "焼いたステーキ肉そのものが写っているときだけ"),
  seed("default-pepper", "ステーキに使う胡椒は、黒・白・緑・ピンクの4種類をオリジナルブレンドしたもの", ["steak"], "焼いたステーキ肉そのものが写っているときだけ"),
  seed("default-hato", "煮込み料理には「はと肉（俵）」という前すね肉の超希少部位を使用している", ["stew"]),
  seed("default-steak-sauce", "ステーキソースは香味野菜・ワイン・醤油を使ったオリジナルで、2週間熟成させてから使用している", ["steak"], "ソースがかかっている、または添えられているときだけ"),
  seed("default-roast-beef", "ローストビーフはランチやコースの一品として提供している", ["roast_beef"]),
  seed("default-dressing", "サラダドレッシングは自家製のフレンチドレッシング", ["salad"]),
  seed("default-drinks", "ワイン各種、日本酒も取り揃えている", ["drink"]),
  seed("default-interior", "隠れ家的な雰囲気で、カウンター8席と2階のテーブル席がある", ["interior"]),
  seed("default-bento", "お弁当も承っている", ["bento"]),
];

function seed(id: string, text: string, dishes: DishCategory[], extraCondition = ""): StoreNote {
  return { id, text, dishes, extraCondition, always: false, until: null, enabled: true, updatedAt: SEEDED_AT };
}

export async function getStoreNotes(): Promise<StoreNote[]> {
  const data = await getJson<StoredNotes>(NOTES_PATH);
  if (!data || !Array.isArray(data.notes)) return DEFAULT_NOTES;
  return data.notes.filter(isValidNote);
}

export async function saveStoreNotes(notes: StoreNote[]): Promise<void> {
  await putJson(NOTES_PATH, { notes } satisfies StoredNotes);
}

// キャプション生成に使うメモ（有効で、期限切れでないもの）
export async function getActiveStoreNotes(): Promise<StoreNote[]> {
  const { dateStr: today } = getJstNow();
  const notes = await getStoreNotes();
  return notes.filter((n) => n.enabled && (n.until === null || n.until >= today));
}

function isValidNote(value: unknown): value is StoreNote {
  const v = value as StoreNote;
  return typeof v?.id === "string" && typeof v?.updatedAt === "string" && parseNoteInput(v) !== null;
}
