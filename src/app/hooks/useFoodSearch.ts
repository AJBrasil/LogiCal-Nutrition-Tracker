import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ModalMacros } from "../types";

export type SearchMatch = Omit<ModalMacros, "time"> & {
  source: string;
  needsLabel?: boolean;
};

interface UseFoodSearchOptions {
  paused: boolean;
  onSelectFood: (item: Omit<ModalMacros, "time">, manual?: boolean) => void;
}

export function useFoodSearch({ paused, onSelectFood }: UseFoodSearchOptions) {
  const [inputVal, setInputVal] = useState(() => localStorage.getItem("logical.draft") || "");
  const [preview, setPreview] = useState<{ query: string; matches: SearchMatch[]; failed: boolean } | null>(null);
  const [products, setProducts] = useState<{
    query: string;
    matches: SearchMatch[];
    loading: boolean;
    message: string;
  } | null>(null);

  const activeSearch = useRef<AbortController | null>(null);
  const suggestionTimer = useRef<number | undefined>(undefined);
  const query = inputVal.trim();

  useEffect(() => () => activeSearch.current?.abort(), []);

  useEffect(() => {
    if (query.length < 3 || paused) return;
    suggestionTimer.current = window.setTimeout(() => void searchOpenFoods(true), 850);
    return () => {
      window.clearTimeout(suggestionTimer.current);
      activeSearch.current?.abort();
    };
  }, [query, paused]);

  useEffect(() => {
    if (!query || paused) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      let matches: SearchMatch[] = [];
      let failed = false;
      try {
        const response = await fetch("/api/foods/search?q=" + encodeURIComponent(query), {
          signal: controller.signal,
        });
        if (!response.ok) throw Error("Food search unavailable");
        const data = await response.json();
        if (!Array.isArray(data)) throw Error("Invalid search response");
        matches = data;
      } catch {
        failed = true;
      }
      if (controller.signal.aborted) return;
      setPreview({ query, matches, failed });
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, paused]);

  async function searchOpenFoods(suggest = false) {
    if (!query) return;
    window.clearTimeout(suggestionTimer.current);
    activeSearch.current?.abort();
    const controller = new AbortController();
    activeSearch.current = controller;
    setProducts({ query, matches: [], loading: true, message: "Searching Open Food Facts…" });
    try {
      const response = await fetch(
        "/api/foods/products?q=" + encodeURIComponent(query) + (suggest ? "&mode=suggest" : ""),
        { signal: controller.signal }
      );
      const data = await response.json();
      if (!response.ok || !Array.isArray(data)) {
        throw Error(data?.error || "Open Food Facts is unavailable.");
      }
      if (!controller.signal.aborted) {
        setProducts({
          query,
          matches: data,
          loading: false,
          message: data.length ? "Open Food Facts products" : "No matching Open Food Facts products.",
        });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : "Product search failed.";
        setProducts({ query, matches: [], loading: false, message });
      }
    }
  }

  async function openSearchResult(match: SearchMatch) {
    const { source: _source, needsLabel, ...food } = match;
    if (!needsLabel) return onSelectFood(food);
    if (!food.barcode) return onSelectFood(food);
    activeSearch.current?.abort();
    const controller = new AbortController();
    activeSearch.current = controller;
    setProducts((prev) => prev && { ...prev, message: "Loading nutrition label…" });
    try {
      const response = await fetch("/api/foods/label?code=" + encodeURIComponent(food.barcode), {
        signal: controller.signal,
      });
      if (!response.ok) throw Error();
      const { source: _labelSource, ...label } = await response.json();
      if (!controller.signal.aborted) onSelectFood(label);
    } catch {
      if (controller.signal.aborted) return;
      onSelectFood({ ...food, calories: 0, protein: 0, carbs: 0, fat: 0 }, true);
      toast("Nutrition label unavailable. Enter values from the package to log this food.");
    } finally {
      if (!controller.signal.aborted) {
        setProducts((prev) => prev && { ...prev, message: "Open Food Facts products" });
      }
    }
  }

  const updateInput = (value: string) => {
    activeSearch.current?.abort();
    setProducts(null);
    setInputVal(value);
    localStorage.setItem("logical.draft", value);
  };

  const clearInput = () => {
    localStorage.removeItem("logical.draft");
    setInputVal("");
    setProducts(null);
    setPreview(null);
  };

  const results = preview?.query === query ? preview : null;
  const liveResults = products?.query === query ? products : null;
  const visibleLocal = (results?.matches ?? []).filter(
    (food) => !food.barcode || !liveResults?.matches.some((product) => product.barcode === food.barcode)
  );
  const localGroups = [
    {
      title: "Saved foods and diary entries",
      foods: visibleLocal.filter((f) => f.source === "Saved food" || f.source === "Diary"),
    },
    { title: "USDA everyday foods", foods: visibleLocal.filter((f) => f.source === "USDA") },
    {
      title: "Cached Open Food Facts products",
      foods: visibleLocal.filter((f) => f.source === "Open Food Facts"),
    },
  ];

  return {
    inputVal,
    query,
    results,
    liveResults,
    localGroups,
    updateInput,
    clearInput,
    searchOpenFoods,
    openSearchResult,
  };
}
