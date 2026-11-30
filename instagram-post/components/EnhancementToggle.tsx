"use client";

interface EnhancementToggleProps {
  useEnhancement: boolean;
  onChange: (useEnhancement: boolean) => void;
}

// 投稿する写真を「加工あり／加工なし」から選ぶ切り替え。
// 表示中のプレビューがそのまま投稿される写真になる（比較ボタンと選択を兼ねる）
export default function EnhancementToggle({ useEnhancement, onChange }: EnhancementToggleProps) {
  const options = [
    { value: true, label: "加工あり" },
    { value: false, label: "加工なし" },
  ];

  return (
    <div className="space-y-1">
      <div
        role="radiogroup"
        aria-label="投稿する写真"
        className="grid grid-cols-2 gap-1 rounded-xl bg-neutral-100 p-1"
      >
        {options.map((opt) => {
          const selected = useEnhancement === opt.value;
          return (
            <button
              key={opt.label}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(opt.value)}
              className={`min-h-11 rounded-lg text-sm font-medium transition-colors ${
                selected ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-neutral-500">
        {useEnhancement
          ? "自然な範囲で少しだけ明るさと色を整えた写真を投稿します"
          : "撮ったままの写真を投稿します（4:5への切り抜きのみ）"}
      </p>
    </div>
  );
}
