import { keys } from "../services/nutrients";
import { ExtraFields } from "./NutritionDetails";
import { changePortionWeight, forServings, referencePortion } from "../services/portions";
import { roundDecimal } from "../utils/nutritionMath";
import { useState } from "react";
import { Barcode, Star, X } from "lucide-react";

import { isFavoriteMeal, saveFavoriteMeal, getFavoriteMeals, removeFavoriteMeal } from "../services/storageService";
import type { MealPeriod } from "../services/storageService";
import type { ModalMacros, ScanMetadata } from "../types";

const PERIOD_LABELS: { key: MealPeriod; label: string; hint: string }[] = [
  { key: "morning", label: "Morning", hint: "6am-12pm" },
  { key: "afternoon", label: "Afternoon", hint: "12-5pm" },
  { key: "evening", label: "Evening", hint: "5pm+" },
];

function confidenceDetails(confidence: ScanMetadata["confidence"]) {
  if (confidence === "high") {
    return {
      label: "Verified serving",
      detail: "Serving nutrition was provided by the product database.",
      className: "bg-[#00D98A]/10 border-[#00D98A]/25 text-[#00D98A]",
    };
  }

  if (confidence === "medium") {
    return {
      label: "Database estimate",
      detail: "Nutrition may be scaled from 100g data. Check the serving before logging.",
      className: "bg-[#FFB84D]/10 border-[#FFB84D]/25 text-[#FFB84D]",
    };
  }

  return {
    label: "Fallback estimate",
    detail: "No product match was found. Edit the values below before logging.",
    className: "bg-[#FF6B6B]/10 border-[#FF6B6B]/25 text-[#FF6B6B]",
  };
}

interface EntryModalProps {
  library?: boolean;
  manualEntry?: boolean;
  initialData: ModalMacros;
  scanMeta?: ScanMetadata;
  onScanAnother?: () => void;
  onClose: () => void;
  onLog: (data: ModalMacros) => void;
}

export default function EntryModal({
  manualEntry = false,
  library = false,
  initialData,
  scanMeta,
  onScanAnother,
  onClose,
  onLog,
}: EntryModalProps) {
  const [data, setData] = useState<ModalMacros>(() => ({ ...initialData, ...referencePortion(initialData) }));
  const [entered, setEntered] = useState<Record<string, boolean>>({});
  const [portions, setPortions] = useState(() => String(roundDecimal(library ? 1 : initialData.servings || 1)));
  const count = Number(portions);
  const validCount = Number.isFinite(count) && count > 0;
  const displayCount = validCount ? roundDecimal(count) : 0;
  const base = referencePortion({ ...data, perServing: undefined });
  const totals = forServings(base, validCount ? count : 0);
  const editPortion = library || manualEntry || !initialData.servingSize;
  const [isFav, setIsFav] = useState<boolean>(() => isFavoriteMeal(initialData.name));

  const gramMode = !!data.fdcId && data.servingSize === "1 g";
  const measures: [string, number][] = [["100 g", 100], ["1 g", 1], ...(data.portions || [])];
  const selectedMeasure = measures.findIndex(([label, grams]) => label === data.servingSize && grams === base.grams);
  function chooseMeasure(index: number) {
    const [label, grams] = measures[index];
    if (!base.grams) return;
    setData((prev) => ({ ...prev, ...changePortionWeight(base, grams), servingSize: label }));
    setPortions(String(roundDecimal(grams === 1 && validCount && totals.grams != null ? totals.grams : 1)));
  }

  const updateMacro = (key: "calories" | "protein" | "carbs" | "fat", val: string) => {
    if (!validCount) return;
    setEntered((prev) => ({ ...prev, [key]: val.trim() !== "" }));
    const n = Math.max(0, Number(val) || 0);
    setData((prev) => ({ ...prev, [key]: n / count }));
  };

  const confidence = scanMeta ? confidenceDetails(scanMeta.confidence) : null;

  return (
    <div className="absolute inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Review food entry"
        className="entry-sheet rounded-t-3xl overflow-y-auto animate-in slide-in-from-bottom duration-200"
        style={{ background: "#1A1A22", borderTop: "1px solid rgba(255,255,255,0.1)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-9 h-1 rounded-full bg-muted" />
        </div>

        <div className="px-4 pt-2 pb-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xl font-semibold">{library ? "Library food" : "Review food entry"}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {scanMeta && confidence && (
            <div className="flex gap-3 items-start rounded-xl bg-[#252530] border border-white/10 p-3 mb-4">
              {scanMeta.imageUrl ? (
                <img
                  src={scanMeta.imageUrl}
                  alt={data.name}
                  className="w-12 h-12 rounded-lg object-contain bg-white/5 border border-white/10 p-1 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                  <Barcode size={22} className="text-[#00D98A]" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {scanMeta.brand && (
                    <span className="text-[10px] tracking-wider uppercase text-[#00D98A] font-medium truncate">
                      {scanMeta.brand}
                    </span>
                  )}
                  <span className={`text-[9px] uppercase tracking-wider rounded-md px-1.5 py-0.5 border ${confidence.className}`}>
                    {confidence.label}
                  </span>
                </div>
                <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                  UPC: {scanMeta.barcode}
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug mt-1">
                  {confidence.detail}
                </p>
              </div>
            </div>
          )}

          {manualEntry && <p className="mb-3">Enter the nutrition for the amount eaten before logging this food.</p>}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-1">
              <span
                className="text-[10px] tracking-widest uppercase text-muted-foreground"
                style={{ fontFamily: "Inter, sans-serif" }}
              >
                Food Item
              </span>
              <button
                hidden={library}
                type="button"
                onClick={() => setIsFav((prev) => !prev)}
                className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full transition-colors border"
                style={{
                  background: isFav ? "rgba(255,184,77,0.15)" : "rgba(255,255,255,0.04)",
                  borderColor: isFav ? "rgba(255,184,77,0.3)" : "rgba(255,255,255,0.08)",
                  color: isFav ? "#FFB84D" : "#888899",
                  fontFamily: "Inter, sans-serif",
                }}
              >
                <Star size={11} fill={isFav ? "#FFB84D" : "none"} />
                <span>{isFav ? "Favorited" : "Favorite"}</span>
              </button>
            </div>
            <input
              type="text"
              value={data.name}
              onChange={(e) => {
                const newName = e.target.value;
                setData((prev) => ({ ...prev, name: newName }));
                setIsFav(isFavoriteMeal(newName));
              }}
              className="w-full bg-[#252530] text-foreground text-[14px] font-medium px-3 py-2 rounded-xl outline-none border border-white/5"
              style={{ fontFamily: "Inter, sans-serif" }}
            />
          </div>

          <fieldset className="entry-group"><legend>Serving size</legend>
            {data.fdcId && <label className="catalog-measure">Measure
              <select value={selectedMeasure} onChange={(e) => chooseMeasure(Number(e.target.value))}>
                {measures.map(([label, grams], index) => (
                  <option value={index} key={index}>
                    {index === 1 ? "Grams" : index === 0 ? "100 g serving" : `${label} (${roundDecimal(grams)} g)`}
                  </option>
                ))}
              </select>
            </label>}
            {!library && <div className="portion-fields serving-summary">
              <label>{gramMode ? "Grams eaten" : "Number of servings"}
                <input type="number" step="any" min="0.01" value={portions} onChange={(e) => setPortions(e.target.value)} />
              </label>
              <div><span>Portion size</span>
                <p>{data.servingSize || (base.grams != null ? roundDecimal(base.grams) + " g" : "1 serving")}</p>
                {data.servingSize && base.grams != null && !/\b(?:g|grams?)\b|\d\s*g\b/i.test(data.servingSize) && (
                  <small>{roundDecimal(base.grams)} g per serving</small>
                )}
              </div>
              <div><span>Total amount eaten</span>
                <output aria-live="polite">
                  {validCount
                    ? totals.grams != null
                      ? roundDecimal(totals.grams) + " g"
                      : displayCount + (displayCount === 1 ? " serving" : " servings")
                    : "—"}
                </output>
              </div>
            </div>}
            {(library || editPortion || referencePortion(initialData).grams == null) && <details open={library || undefined} className="portion-definition">
              <summary>Define one serving</summary>
              <div className="portion-fields">
                {editPortion && <label>Portion description
                  <input placeholder="e.g. 1 bar (40 g)" value={data.servingSize || ""} onChange={(e) => setData({ ...data, servingSize: e.target.value })} />
                </label>}
                <label>Grams per serving
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="Unknown"
                    value={base.grams != null ? roundDecimal(base.grams) : ""}
                    onChange={(e) => setData({ ...data, grams: Number(e.target.value) > 0 ? Number(e.target.value) : undefined })}
                  />
                </label>
              </div>
            </details>}
            {(isFav || library) && <div className="portion-fields">
              {library && <label>Barcode <input inputMode="numeric" value={data.barcode || ""} onChange={(e) => setData({ ...data, barcode: e.target.value.replace(/\D/g, "") })} /></label>}
              {(isFav || library) && <label> Food alias <input placeholder="my usual chicken" value={data.alias || ""} onChange={(e) => setData({ ...data, alias: e.target.value })} /></label>}
            </div>}
          </fieldset>

          <div className="mb-4">
            <div
              className="text-[10px] tracking-widest uppercase text-muted-foreground mb-2"
              style={{ fontFamily: "Inter, sans-serif" }}
            >
              Add to
            </div>
            <div className="flex gap-2">
              {PERIOD_LABELS.map(({ key, label, hint }) => {
                const active = data.time === key;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setData((prev) => ({ ...prev, time: key }))}
                    className="flex-1 flex flex-col items-center py-2 rounded-xl transition-all duration-150"
                    style={{
                      background: active ? "rgba(0,217,138,0.12)" : "rgba(255,255,255,0.04)",
                      border: `1px solid ${active ? "rgba(0,217,138,0.35)" : "rgba(255,255,255,0.07)"}`,
                    }}
                  >
                    <span
                      className="text-[12px] font-medium"
                      style={{ fontFamily: "Inter, sans-serif", color: active ? "#00D98A" : "#888899" }}
                    >
                      {label}
                    </span>
                    <span
                      className="text-[9px] mt-0.5"
                      style={{ fontFamily: "DM Mono, monospace", color: active ? "rgba(0,217,138,0.6)" : "#444455" }}
                    >
                      {hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <fieldset className="entry-group" disabled={!validCount}>
            <legend>
              {library
                ? "Nutrition per serving"
                : validCount
                  ? `Nutrition for ${displayCount} ${gramMode ? "g" : displayCount === 1 ? "serving" : "servings"}`
                  : "Nutrition for amount eaten"}
            </legend>
            <div className="flex items-baseline justify-between mb-3">
              <span
                className="text-[11px] tracking-widest uppercase text-muted-foreground"
                style={{ fontFamily: "Inter, sans-serif" }}
              >
                Calories
              </span>
              <div className="rounded-md overflow-hidden" style={{ background: "#252530" }}>
                <input
                  type="number"
                  step="any"
                  min="0"
                  aria-label="Calories"
                  placeholder="kcal"
                  value={!validCount || (manualEntry && !entered.calories) ? "" : totals.calories}
                  onChange={(e) => updateMacro("calories", e.target.value)}
                  className="w-24 text-right text-[22px] font-mono font-medium bg-transparent text-[#00D98A] px-2 py-1 outline-none"
                  style={{ fontFamily: "DM Mono, monospace" }}
                />
              </div>
            </div>

            {(["protein", "carbs", "fat"] as const).map((key) => (
              <div key={key} className="flex items-center justify-between mb-3">
                <span
                  className="text-[11px] tracking-widest uppercase text-muted-foreground capitalize"
                  style={{ fontFamily: "Inter, sans-serif" }}
                >
                  {key}
                </span>
                <div className="flex items-center gap-2">
                  <div className="rounded-md overflow-hidden" style={{ background: "#252530" }}>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      aria-label={key}
                      value={!validCount || (manualEntry && !entered[key]) ? "" : totals[key]}
                      onChange={(e) => updateMacro(key, e.target.value)}
                      className="w-16 text-right text-[15px] font-mono font-medium bg-transparent text-foreground px-2 py-1.5 outline-none"
                      style={{ fontFamily: "DM Mono, monospace" }}
                    />
                  </div>
                  <span className="text-[11px] text-muted-foreground w-4" style={{ fontFamily: "DM Mono, monospace" }}>
                    g
                  </span>
                </div>
              </div>
            ))}

            <details>
              <summary>Nutrition label details</summary>
              <ExtraFields
                value={validCount ? totals : {}}
                onChange={(next) => {
                  const key = keys.find((k) => next[k] !== totals[k]);
                  if (key && validCount) setData((prev) => ({ ...prev, [key]: next[key] == null ? undefined : next[key] / count }));
                }}
              />
            </details>
          </fieldset>

          <div className="flex gap-3">
            {onScanAnother ? (
              <button
                type="button"
                onClick={onScanAnother}
                className="flex-1 py-3.5 rounded-xl border border-border text-foreground text-[14px] font-medium transition-colors active:opacity-70"
                style={{ fontFamily: "Inter, sans-serif" }}
              >
                Scan another
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3.5 rounded-xl border border-border text-foreground text-[14px] font-medium transition-colors active:opacity-70"
                style={{ fontFamily: "Inter, sans-serif" }}
              >
                Cancel
              </button>
            )}
            <button
              disabled={(manualEntry && !Object.values(entered).some(Boolean)) || !data.name.trim() || !validCount}
              onClick={() => {
                const single = { ...data, ...base, servings: 1, perServing: base };
                if (library) {
                  onLog(single);
                  return;
                }
                if (isFav && data.name.trim()) {
                  saveFavoriteMeal(single);
                } else {
                  const existing = getFavoriteMeals().find((f) => f.name.toLowerCase() === data.name.toLowerCase());
                  if (existing) removeFavoriteMeal(existing.id);
                }
                onLog({ ...single, ...forServings(base, count), servings: roundDecimal(count) });
              }}
              className="flex-[2] py-3.5 rounded-xl text-[14px] font-medium transition-colors active:opacity-80"
              style={{ background: "#00D98A", color: "#0A0A0C", fontFamily: "Inter, sans-serif" }}
            >
              {library
                ? "Save food"
                : ("id" in initialData ? "Save to " : "Log to ") +
                  (PERIOD_LABELS.find((p) => p.key === data.time)?.label ?? data.time)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
