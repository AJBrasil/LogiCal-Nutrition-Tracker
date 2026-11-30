import { Mic, Scan } from "lucide-react";
import { roundDecimal } from "../utils/nutritionMath";
import type { ModalMacros } from "../types";
import type { SearchMatch } from "../hooks/useFoodSearch";

interface FoodSearchComposerProps {
  inputVal: string;
  query: string;
  showResults: boolean;
  results: { query: string; matches: SearchMatch[]; failed: boolean } | null;
  liveResults: { query: string; matches: SearchMatch[]; loading: boolean; message: string } | null;
  localGroups: { title: string; foods: SearchMatch[] }[];
  onInputChange: (val: string) => void;
  onSubmitSearch: () => void;
  onOpenVoice: () => void;
  onOpenScanner: () => void;
  onSelectLocal: (food: Omit<ModalMacros, "time">) => void;
  onSelectLive: (food: SearchMatch) => void;
  onQuickAdd: (query: string) => void;
}

export default function FoodSearchComposer({
  inputVal,
  query,
  showResults,
  results,
  liveResults,
  localGroups,
  onInputChange,
  onSubmitSearch,
  onOpenVoice,
  onOpenScanner,
  onSelectLocal,
  onSelectLive,
  onQuickAdd,
}: FoodSearchComposerProps) {
  return (
    <div
      className="diary-compose px-4 pt-1 pb-2 shrink-0"
      style={{ borderTop: "1px solid rgba(255,255,255,0.06)" }}
    >
      <div className="flex items-center gap-2 rounded-xl px-4 py-3" style={{ background: "#1A1A22" }}>
        <input
          aria-label="Search for food"
          value={inputVal}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              onSubmitSearch();
            }
          }}
          placeholder="Search foods or brands…"
          className="flex-1 bg-transparent text-foreground text-[13px] outline-none placeholder:text-muted-foreground min-w-0"
          style={{ fontFamily: "Inter, sans-serif" }}
        />
        <button
          onClick={onOpenVoice}
          className="text-muted-foreground hover:text-[#00D98A] transition-colors shrink-0 ml-1 p-1"
          title="Voice food logging"
        >
          <Mic size={18} />
        </button>
        <button
          onClick={onOpenScanner}
          className="text-muted-foreground hover:text-[#00D98A] transition-colors shrink-0 p-1"
          title="Scan barcode"
        >
          <Scan size={18} />
        </button>
      </div>
      {query && showResults && (
        <div className="food-results" aria-label="Food search results">
          {(!results || results.failed || !results.matches.length) && (
            <p role="status">
              {!results
                ? "Searching foods…"
                : results.failed
                  ? "Database unavailable. You can still enter a meal."
                  : "No local matches."}
            </p>
          )}
          {localGroups
            .filter((group) => group.foods.length > 0)
            .map(({ title, foods }) => (
              <section key={title}>
                <h3>{title}</h3>
                {foods.map(({ source, ...food }) => (
                  <button
                    type="button"
                    key={food.fdcId || food.name}
                    onClick={() => onSelectLocal(food)}
                  >
                    <span>
                      <strong>{food.name}</strong>
                      <small>
                        {source === "Saved food" || source === "Diary" ? source + " · " : ""}
                        {food.servings && food.servings !== 1 ? roundDecimal(food.servings) + " × " : ""}
                        {food.servingSize || "1 logged portion"}
                      </small>
                    </span>
                    <span>{roundDecimal(food.calories)} kcal</span>
                  </button>
                ))}
              </section>
            ))}
          {query.length < 3 && <p>Type at least 3 characters to search Open Food Facts.</p>}
          {liveResults && liveResults.message !== "Open Food Facts products" && (
            <p role="status">{liveResults.message}</p>
          )}
          {!!liveResults?.matches.length && (
            <section>
              <h3>Live Open Food Facts products</h3>
              {liveResults.matches.map((food) => (
                <button
                  type="button"
                  key={food.barcode || food.name}
                  onClick={() => onSelectLive(food)}
                >
                  <span>
                    <strong>{food.name}</strong>
                    <small>{food.servingSize || "Packaged product"}</small>
                  </span>
                  <span>{food.needsLabel ? "View label" : roundDecimal(food.calories) + " kcal"}</span>
                </button>
              ))}
              <a
                href="https://openfoodfacts.org"
                target="_blank"
                rel="noreferrer"
                className="px-3 underline text-xs"
              >
                Data from Open Food Facts (ODbL)
              </a>
            </section>
          )}
          <button type="button" onClick={() => onQuickAdd(query)}>
            <span>
              <strong>Quick Add</strong>
              <small>Create an editable entry from “{query}”</small>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
