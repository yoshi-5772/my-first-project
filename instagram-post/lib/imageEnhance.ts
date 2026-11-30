// ブラウザ側でのみ実行する（"use client"なコンポーネントから呼ぶ）
// 既存棚卸しアプリ index.html の FileReader→canvas リサイズパターンを踏襲

export interface EnhancedImage {
  beforeDataUrl: string; // 加工前プレビュー
  afterDataUrl: string; // 加工後プレビュー
  blob: Blob; // アップロード用JPEG（加工あり）
  originalBlob: Blob; // アップロード用JPEG（加工なし。クロップ・縮小のみ）
  width: number;
  height: number;
}

// 「加工あり／なし」の選択に応じて、投稿・アップロードに使う写真を返す。
// プレビューと実際に投稿される写真が必ず一致するよう、選択はこの関数に集約する
export function selectPhoto(
  image: EnhancedImage,
  useEnhancement: boolean,
): { blob: Blob; dataUrl: string } {
  return useEnhancement
    ? { blob: image.blob, dataUrl: image.afterDataUrl }
    : { blob: image.originalBlob, dataUrl: image.beforeDataUrl };
}

const TARGET_RATIO = 4 / 5; // Instagramの縦長投稿比率
const MAX_WIDTH = 1440;
// Vercel Functionsのリクエストボディ上限（既定4.5MB）に対して十分な余裕を残すサイズ
const MAX_BYTES = 3 * 1024 * 1024;
// 「わざとらしく見えない」ことを最優先にした補正パラメータ。調整UIは持たせない。
// 固定倍率で一律に掛けるのではなく、写真ごとの状態を測ってから「足りない分だけ」補う。
//
// 明るさ: 平均輝度がこれ未満の暗い写真だけを持ち上げる。すでに明るい写真には何もしない
const EXPOSURE_TARGET = 0.48;
// 明るさ: 平均輝度を持ち上げる量の上限（暗い店内写真でも、ここまでしか明るくしない）
const EXPOSURE_MAX_LIFT = 0.08;
// 明るさ: ガンマの下限。これより小さく（＝強く明るく）はしない
const EXPOSURE_MIN_GAMMA = 0.82;
// コントラスト: S字カーブの強さ（0=変化なし）。両端（真っ黒・真っ白）は動かさないので白飛び・黒つぶれしない
const CONTRAST_AMOUNT = 0.22;
// 鮮やかさ: くすんだ色ほど強く、もともと鮮やかな色（肉の赤、デミグラスの茶色）ほど弱く効かせる。
// 一律に彩度を上げると、鮮やかな色が真っ先に不自然になるため
const VIBRANCE = 0.2;

export async function enhancePhoto(file: File): Promise<EnhancedImage> {
  const img = await loadImage(file);
  const { sx, sy, sw, sh } = centerCropRect(img.naturalWidth, img.naturalHeight, TARGET_RATIO);

  const width = Math.min(MAX_WIDTH, sw);
  const height = Math.round(width / TARGET_RATIO);

  const beforeCanvas = drawToCanvas(img, sx, sy, sw, sh, width, height);
  const afterCanvas = drawToCanvas(img, sx, sy, sw, sh, width, height);
  applyEnhancement(afterCanvas);

  const [blob, originalBlob] = await Promise.all([
    canvasToJpegUnderLimit(afterCanvas, MAX_BYTES),
    canvasToJpegUnderLimit(beforeCanvas, MAX_BYTES),
  ]);

  return {
    beforeDataUrl: beforeCanvas.toDataURL("image/jpeg", 0.9),
    afterDataUrl: afterCanvas.toDataURL("image/jpeg", 0.9),
    blob,
    originalBlob,
    width,
    height,
  };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image_load_failed"));
    };
    img.src = url;
  });
}

function centerCropRect(width: number, height: number, targetRatio: number) {
  const currentRatio = width / height;
  if (currentRatio > targetRatio) {
    const sw = Math.round(height * targetRatio);
    return { sx: Math.round((width - sw) / 2), sy: 0, sw, sh: height };
  }
  const sh = Math.round(width / targetRatio);
  return { sx: 0, sy: Math.round((height - sh) / 2), sw: width, sh };
}

function drawToCanvas(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unsupported");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, width, height);
  return canvas;
}

// 明るさ・コントラスト・鮮やかさの補正をピクセル単位で自前計算する。
// ctx.filterはiOS Safari 17未満では黙って無視され、加工が一切効かないため使わない
function applyEnhancement(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unsupported");

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  enhancePixels(imageData.data);
  ctx.putImageData(imageData, 0, 0);
}

// RGBA配列をその場で補正する。canvasに依存しない純粋な処理なので、単体で検証できるよう切り出している
export function enhancePixels(data: Uint8ClampedArray): void {
  const lut = buildToneCurve(measureMeanLuma(data));

  for (let i = 0; i < data.length; i += 4) {
    // 1. 明るさ＋コントラスト（チャンネルごとにトーンカーブを当てる）
    let r = lut[data[i]];
    let g = lut[data[i + 1]];
    let b = lut[data[i + 2]];

    // 2. 鮮やかさ（くすんだ色ほど強く、鮮やかな色ほど弱く）
    const max = Math.max(r, g, b);
    if (max > 0) {
      const sat = (max - Math.min(r, g, b)) / max;
      const boost = 1 + VIBRANCE * (1 - sat);
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * boost;
      g = luma + (g - luma) * boost;
      b = luma + (b - luma) * boost;
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    // Uint8ClampedArrayへの代入は自動で0〜255に丸められる
  }
}

// 写真全体の平均輝度（0〜1）。全画素を見る必要はないので間引いて測る
function measureMeanLuma(data: Uint8ClampedArray): number {
  const step = 4 * 16;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += step) {
    sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    count++;
  }
  return count > 0 ? sum / count / 255 : 0.5;
}

// 明るさ（ガンマ）とコントラスト（S字カーブ）を1本の対応表にまとめる。
// どちらも 0→0、255→255 を動かさないので、白飛び・黒つぶれを新たに作らない
function buildToneCurve(meanLuma: number): Float32Array {
  const gamma = exposureGamma(meanLuma);
  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    let x = Math.pow(v / 255, gamma);
    const s = x * x * (3 - 2 * x); // smoothstep: 中間調の傾きを上げ、両端をなだらかにする
    x = x + CONTRAST_AMOUNT * (s - x);
    lut[v] = x * 255;
  }
  return lut;
}

// 暗い写真ほど明るく、すでに明るい写真には何もしない（gamma=1）
function exposureGamma(meanLuma: number): number {
  if (meanLuma >= EXPOSURE_TARGET || meanLuma <= 0.01) return 1;
  const target = Math.min(EXPOSURE_TARGET, meanLuma + EXPOSURE_MAX_LIFT);
  const gamma = Math.log(target) / Math.log(meanLuma);
  return Math.max(EXPOSURE_MIN_GAMMA, Math.min(1, gamma));
}

async function canvasToJpegUnderLimit(canvas: HTMLCanvasElement, maxBytes: number): Promise<Blob> {
  let quality = 0.85;
  for (let i = 0; i < 5; i++) {
    const blob = await canvasToBlob(canvas, quality);
    if (blob.size <= maxBytes || quality <= 0.5) return blob;
    quality -= 0.1;
  }
  return canvasToBlob(canvas, 0.5);
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("encode_failed"))),
      "image/jpeg",
      quality,
    );
  });
}
