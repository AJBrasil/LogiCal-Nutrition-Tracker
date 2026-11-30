import type {PortionInfo} from "./portions.ts";
import {scaleExtras,type Extras,type Nutrient} from "./nutrients.ts";
import {roundDecimal} from "../utils/nutritionMath.ts";

import { serverMode, records, change, healthExports } from "./serverSync.ts";
export type MealPeriod = "morning" | "afternoon" | "evening";

export interface MealComponent {
  food: Extras & {id:number; name:string; servingSize?:string; grams?:number; calories:number; protein:number; carbs:number; fat:number};
  quantity:number;
}

export interface FoodEntry extends Extras, PortionInfo {
  meal?:{items:MealComponent[]};
  grams?:number;
  recipe?:{yield:number;items:{name:string;quantity:number}[]};
  id: number;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  time: MealPeriod;
  servingSize?: string;
  barcode?: string;
  createdAt?: string;
  alias?: string;
  syncedToHealth?: boolean;
}

export type Phase = "cut" | "recomp" | "bulk";

export interface Targets {
  optional?:Extras & {water?:number};
  visible?: (Nutrient|"water")[];
  phase: Phase;
  weeklyRate: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  proteinLocked: boolean;
}

export interface HealthSyncSettings {
  autoSync: boolean;
  syncCalories: boolean;
  syncProtein: boolean;
  syncCarbs: boolean;
  syncFat: boolean;
  lastSyncTimestamp: number | null;
}

export interface DayAnalytics {
  day: string;
  date: string;
  cals: number;
  protein: number;
  carbs: number;
  fat: number;
  logged: boolean;
  targets: Targets;
}

const STORAGE_KEYS = {
  ENTRIES: "logical_entries_by_date",
  TARGETS: "logical_nutrition_targets",
  HEALTH_SYNC: "logical_health_sync_settings",
  FAVORITES: "logical_favorite_meals",
  ONBOARDING_COMPLETED: "logical_onboarding_completed",
};

export const DEFAULT_TARGETS: Targets = {
  phase: "cut",
  weeklyRate: 0.5,
  calories: 2400,
  protein: 200,
  carbs: 220,
  fat: 65,
  proteinLocked: false,
};

export const DEFAULT_HEALTH_SYNC: HealthSyncSettings = {
  autoSync: false,
  syncCalories: true,
  syncProtein: true,
  syncCarbs: true,
  syncFat: true,
  lastSyncTimestamp: null,
};

export function formatDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const monthName = target.toLocaleString("en-US", { month: "short" });

  if (diffDays === 0) return `Today, ${monthName} ${d}`;
  if (diffDays === -1) return `Yesterday, ${monthName} ${d}`;
  if (diffDays === 1) return `Tomorrow, ${monthName} ${d}`;

  return `${target.toLocaleString("en-US", { weekday: "short" })}, ${monthName} ${d}`;
}

const INITIAL_DEMO_ENTRIES: Record<string, FoodEntry[]> = {
  [formatDateKey(new Date())]: [
    { id: 1, name: "Greek Yogurt, Plain (2% Fage)", calories: 130, protein: 17, carbs: 8, fat: 4, time: "morning", servingSize: "1 cup (170g)" },
    { id: 2, name: "Blueberries, 1 cup", calories: 84, protein: 1, carbs: 21, fat: 0, time: "morning", servingSize: "1 cup" },
    { id: 3, name: "Cold Brew, black", calories: 5, protein: 0, carbs: 1, fat: 0, time: "morning", servingSize: "12 oz" },
    { id: 4, name: "4oz Chicken Breast, grilled", calories: 187, protein: 35, carbs: 0, fat: 4, time: "afternoon", servingSize: "4 oz" },
    { id: 5, name: "Brown Rice, 3/4 cup cooked", calories: 163, protein: 4, carbs: 34, fat: 1, time: "afternoon", servingSize: "3/4 cup" },
    { id: 6, name: "Broccoli, steamed, 1 cup", calories: 55, protein: 4, carbs: 11, fat: 1, time: "afternoon", servingSize: "1 cup" },
    { id: 7, name: "Salmon, Atlantic, 5oz", calories: 292, protein: 40, carbs: 0, fat: 14, time: "evening", servingSize: "5 oz" },
    { id: 8, name: "Sweet Potato, medium", calories: 103, protein: 2, carbs: 24, fat: 0, time: "evening", servingSize: "1 medium" },
  ],
};

// ─── Storage Operations ───────────────────────────────────────────────────────

function isMealPeriod(value: unknown): value is MealPeriod {
  return value === "morning" || value === "afternoon" || value === "evening";
}

function normalizeEntry(value: unknown): FoodEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Partial<FoodEntry>;
  if (
    typeof entry.id !== "number" ||
    typeof entry.name !== "string" ||
    !isMealPeriod(entry.time)
  ) {
    return null;
  }

  return {
    id: entry.id,
    ...scaleExtras(entry),
    grams: entry.grams != null && Number.isFinite(Number(entry.grams)) ? roundDecimal(Number(entry.grams)) : undefined,
    recipe: entry.recipe,
    meal: entry.meal,
    servings: entry.servings != null && Number.isFinite(Number(entry.servings)) ? roundDecimal(Number(entry.servings)) : undefined,
    perServing: entry.perServing,
    fdcId: entry.fdcId,
    portions: entry.portions,
    createdAt: entry.createdAt, alias: entry.alias,
    name: entry.name,
    calories: roundDecimal(Number(entry.calories) || 0),
    protein: roundDecimal(Number(entry.protein) || 0),
    carbs: roundDecimal(Number(entry.carbs) || 0),
    fat: roundDecimal(Number(entry.fat) || 0),
    time: entry.time,
    servingSize: typeof entry.servingSize === "string" ? entry.servingSize : undefined,
    barcode: typeof entry.barcode === "string" ? entry.barcode : undefined,
    syncedToHealth: typeof entry.syncedToHealth === "boolean" ? entry.syncedToHealth : undefined,
  };
}

function normalizeStorageMap(value: unknown): Record<string, FoodEntry[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.entries(value as Record<string, unknown>).reduce<Record<string, FoodEntry[]>>(
    (acc, [dateKey, entries]) => {
      if (!Array.isArray(entries)) return acc;
      acc[dateKey] = entries
        .map(normalizeEntry)
        .filter((entry): entry is FoodEntry => entry !== null);
      return acc;
    },
    {}
  );
}

function getInitialDemoEntries(): Record<string, FoodEntry[]> {
  return JSON.parse(JSON.stringify(INITIAL_DEMO_ENTRIES));
}

function getStorageMap(): Record<string, FoodEntry[]> {
  if (serverMode) {
    const days: Record<string,FoodEntry[]> = {};
    for (const [key,item] of Object.entries(records())) {
      if (key.startsWith('meal:')) {
        const entry = normalizeEntry(item);
        if (entry) (days[key.split(':')[1]] ||= []).push(entry);
      }
    }
    for (const day of Object.values(days)) day.sort((a,b)=>(b.createdAt || "").localeCompare(a.createdAt || "") || b.id-a.id);
    return days;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.ENTRIES);
    if (!raw) {
      const initial = getInitialDemoEntries();
      localStorage.setItem(STORAGE_KEYS.ENTRIES, JSON.stringify(initial));
      return initial;
    }
    return normalizeStorageMap(JSON.parse(raw));
  } catch {
    return getInitialDemoEntries();
  }
}

function setStorageMap(data: Record<string, FoodEntry[]>): void {
  try {
    localStorage.setItem(STORAGE_KEYS.ENTRIES, JSON.stringify(data));
  } catch (err) {
    console.error("Failed to save entries to localStorage", err);
  }
}

export function getEntriesForDate(dateKey: string): FoodEntry[] {
  const map = getStorageMap();
  return map[dateKey] || [];
}

export function saveEntry(dateKey: string, entry: Omit<FoodEntry, "id">): FoodEntry {
  const map = getStorageMap();
  const current = map[dateKey] || [];

  let newId = serverMode ? Math.floor(Math.random()*Number.MAX_SAFE_INTEGER) : Date.now() + Math.floor(Math.random() * 10000);
  while (current.some((e) => e.id === newId)) {
    newId++;
  }

  const newEntry: FoodEntry = {
    id: newId,
    name: (typeof entry.name === "string" ? entry.name.trim() : "") || "Meal Entry",
    calories: roundDecimal(Math.max(0, Number(entry.calories) || 0)),
    protein: roundDecimal(Math.max(0, Number(entry.protein) || 0)),
    carbs: roundDecimal(Math.max(0, Number(entry.carbs) || 0)),
    fat: roundDecimal(Math.max(0, Number(entry.fat) || 0)),
    time: entry.time,
    servingSize: entry.servingSize,
    ...scaleExtras(entry),
    grams: entry.grams != null && Number.isFinite(Number(entry.grams)) ? roundDecimal(Number(entry.grams)) : undefined,
    recipe: entry.recipe,
    meal: entry.meal,
    servings: entry.servings != null && Number.isFinite(Number(entry.servings)) ? roundDecimal(Number(entry.servings)) : undefined,
    perServing: entry.perServing,
    fdcId: entry.fdcId,
    portions: entry.portions,
    barcode: entry.barcode,
    syncedToHealth: entry.syncedToHealth,
  };

  if (serverMode) {
    const now = new Date();
    newEntry.createdAt = new Date(dateKey+'T'+now.toTimeString().slice(0,8)).toISOString();
    newEntry.alias = entry.alias;
    change([[`meal:${dateKey}:${newId}`,newEntry]]);
    return newEntry;
  }
  map[dateKey] = [newEntry, ...current];
  setStorageMap(map);
  return newEntry;
}

export function updateEntry(dateKey: string, entry: FoodEntry): FoodEntry {
  const normalized = normalizeEntry({
    ...entry,
    calories: Math.max(0, Number(entry.calories) || 0),
    protein: Math.max(0, Number(entry.protein) || 0),
    carbs: Math.max(0, Number(entry.carbs) || 0),
    fat: Math.max(0, Number(entry.fat) || 0),
  }) ?? { ...entry, name: entry.name.trim() || "Meal Entry" };

  if (serverMode) {
    change([[`meal:${dateKey}:${normalized.id}`, normalized]]);
    return normalized;
  }
  const map = getStorageMap();
  const current = map[dateKey] || [];
  const idx = current.findIndex((e) => e.id === normalized.id);
  map[dateKey] = idx >= 0
    ? current.map((e) => (e.id === normalized.id ? normalized : e))
    : [normalized, ...current];
  setStorageMap(map);
  return normalized;
}

export function saveEntriesBatch(dateKey: string, entries: FoodEntry[]): void {
  if (!entries.length) return;
  if (serverMode) {
    change(entries.map((e) => [`meal:${dateKey}:${e.id}`, e]));
    return;
  }
  const map = getStorageMap();
  const current = map[dateKey] || [];
  map[dateKey] = [...entries, ...current];
  setStorageMap(map);
}

export function deleteEntriesBatch(dateKey: string, ids: number[]): void {
  if (!ids.length) return;
  if (serverMode) {
    change(ids.map((id) => [`meal:${dateKey}:${id}`, null]));
    return;
  }
  const idSet = new Set(ids);
  const map = getStorageMap();
  map[dateKey] = (map[dateKey] || []).filter((e) => !idSet.has(e.id));
  setStorageMap(map);
}

export function getWaterForDate(dateKey: string): number {
  if (serverMode) {
    return Object.entries(records())
      .filter(([k]) => k.startsWith("water:" + dateKey + ":"))
      .reduce((sum, [, v]) => sum + Number(v || 0), 0);
  }
  try {
    const raw = JSON.parse(localStorage.getItem("logical_water_by_date") || "{}");
    return Number(raw[dateKey]) || 0;
  } catch {
    return 0;
  }
}

export function logWater(dateKey: string, amountMl: number): string {
  const safe = roundDecimal(Math.max(0, Number(amountMl) || 0));
  const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  const key = `water:${dateKey}:${id}`;
  if (serverMode) {
    change([[key, safe]]);
    return key;
  }
  try {
    const raw = JSON.parse(localStorage.getItem("logical_water_by_date") || "{}");
    raw[dateKey] = roundDecimal((Number(raw[dateKey]) || 0) + safe);
    localStorage.setItem("logical_water_by_date", JSON.stringify(raw));
  } catch {
    // ignore
  }
  return key;
}

export function deleteWater(key: string, amountMl?: number): void {
  if (serverMode) {
    change([[key, null]]);
    return;
  }
  const dateKey = key.split(":")[1];
  if (!dateKey || amountMl == null) return;
  try {
    const raw = JSON.parse(localStorage.getItem("logical_water_by_date") || "{}");
    raw[dateKey] = roundDecimal(Math.max(0, (Number(raw[dateKey]) || 0) - amountMl));
    localStorage.setItem("logical_water_by_date", JSON.stringify(raw));
  } catch {
    // ignore
  }
}

export function getWeights(): { date: string; weight: number }[] {
  if (serverMode) {
    return Object.entries(records())
      .filter(([k]) => k.startsWith("weight:"))
      .map(([k, v]) => ({ date: k.slice(7), weight: Number(v) }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }
  try {
    const raw = JSON.parse(localStorage.getItem("logical_weights_by_date") || "{}") as Record<string, number>;
    return Object.entries(raw)
      .map(([date, weight]) => ({ date, weight: Number(weight) }))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return [];
  }
}

export function logWeight(dateKey: string, weight: number): void {
  const safe = roundDecimal(Math.max(0.1, Number(weight) || 0));
  if (serverMode) {
    change([["weight:" + dateKey, safe]]);
    return;
  }
  try {
    const raw = JSON.parse(localStorage.getItem("logical_weights_by_date") || "{}");
    raw[dateKey] = safe;
    localStorage.setItem("logical_weights_by_date", JSON.stringify(raw));
  } catch {
    // ignore
  }
}

export function deleteEntry(dateKey: string, id: number): FoodEntry | null {
  const map = getStorageMap();
  const current = map[dateKey] || [];
  const found = current.find((e) => e.id === id) || null;
  if(serverMode) { change([[`meal:${dateKey}:${id}`,null]]); return found; }
  map[dateKey] = current.filter((e) => e.id !== id);
  setStorageMap(map);
  return found;
}

export function getDailyTotals(entries: FoodEntry[]) {
  const raw = entries.reduce(
    (acc, e) => ({
      calories: acc.calories + (Number(e.calories) || 0),
      protein: acc.protein + (Number(e.protein) || 0),
      carbs: acc.carbs + (Number(e.carbs) || 0),
      fat: acc.fat + (Number(e.fat) || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
  return {
    calories: roundDecimal(raw.calories),
    protein: roundDecimal(raw.protein),
    carbs: roundDecimal(raw.carbs),
    fat: roundDecimal(raw.fat),
  };
}

export function getAnalyticsData(daysCount: number = 7): DayAnalytics[] {
  const map = getStorageMap();
  const result: DayAnalytics[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (let i = daysCount - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateKey = formatDateKey(d);
    const dayEntries = map[dateKey] || [];
    const totals = getDailyTotals(dayEntries);
    const isLogged = dayEntries.length > 0;

    result.push({
      day: daysCount === 7 ? d.toLocaleString("en-US", { weekday: "short" }) : `${d.getDate()}`,
      date: `${d.toLocaleString("en-US", { month: "short" })} ${d.getDate()}`,
      cals: totals.calories,
      protein: totals.protein,
      carbs: totals.carbs,
      fat: totals.fat,
      logged: isLogged, targets:getTargets(dateKey),
    });
  }

  return result;
}

export function getTargets(date = formatDateKey()): Targets {
  if(serverMode) {
    const all=records();
    const key=Object.keys(all).filter(k=>k.startsWith('goal:') && k.slice(5)<=date).sort().pop();
    return key ? (all[key] as Targets) : DEFAULT_TARGETS;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TARGETS);
    if (!raw) return DEFAULT_TARGETS;
    return { ...DEFAULT_TARGETS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_TARGETS;
  }
}

export function saveTargets(targets: Targets,date=formatDateKey()): void {
  if(serverMode) {change([["goal:"+date,targets]]);return;}
  try {
    localStorage.setItem(STORAGE_KEYS.TARGETS, JSON.stringify(targets));
  } catch (err) {
    console.error("Failed to save targets", err);
  }
}

export function getHealthSyncSettings(): HealthSyncSettings {
  if(serverMode) return (records().settings as HealthSyncSettings | undefined) || DEFAULT_HEALTH_SYNC;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HEALTH_SYNC);
    if (!raw) return DEFAULT_HEALTH_SYNC;
    return { ...DEFAULT_HEALTH_SYNC, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_HEALTH_SYNC;
  }
}

export function saveHealthSyncSettings(settings: HealthSyncSettings): void {
  if(serverMode) {change([["settings",settings]]);return;};
  try {
    localStorage.setItem(STORAGE_KEYS.HEALTH_SYNC, JSON.stringify(settings));
  } catch (err) {
    console.error("Failed to save health sync settings", err);
  }
}

export function isOnboardingCompleted(): boolean {
  if(serverMode) return !!records().onboarded;
  try {
    return localStorage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETED) === "true";
  } catch {
    return true;
  }
}

export function setOnboardingCompleted(completed: boolean): void {
  if(serverMode) {change([["onboarded",completed]]);return;};
  try {
    localStorage.setItem(STORAGE_KEYS.ONBOARDING_COMPLETED, completed ? "true" : "false");
  } catch (err) {
    console.error("Failed to save onboarding completion status", err);
  }
}

export function resetAllData(): void {
  localStorage.removeItem(STORAGE_KEYS.ENTRIES);
  localStorage.removeItem(STORAGE_KEYS.TARGETS);
  localStorage.removeItem(STORAGE_KEYS.HEALTH_SYNC);
  localStorage.removeItem(STORAGE_KEYS.FAVORITES);
  localStorage.removeItem(STORAGE_KEYS.ONBOARDING_COMPLETED);
}

export function loadDemoData(): void {
  const map: Record<string, FoodEntry[]> = { ...INITIAL_DEMO_ENTRIES };
  const today = new Date();

  // Populate realistic previous days
  for (let i = 1; i <= 6; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = formatDateKey(d);
    if (i === 3) continue; // simulate 1 missed day

    const factor = 1 + (Math.sin(i) * 0.1);
    map[key] = [
      { id: Date.now() + i * 10 + 1, name: "Egg & Avocado Sourdough", calories: Math.round(420 * factor), protein: Math.round(24 * factor), carbs: Math.round(36 * factor), fat: Math.round(18 * factor), time: "morning" },
      { id: Date.now() + i * 10 + 2, name: "Grilled Chicken Rice Bowl", calories: Math.round(680 * factor), protein: Math.round(58 * factor), carbs: Math.round(72 * factor), fat: Math.round(14 * factor), time: "afternoon" },
      { id: Date.now() + i * 10 + 3, name: "Whey Protein Shake", calories: 150, protein: 30, carbs: 3, fat: 2, time: "afternoon" },
      { id: Date.now() + i * 10 + 4, name: "Sirloin Steak & Roasted Potatoes", calories: Math.round(750 * factor), protein: Math.round(62 * factor), carbs: Math.round(55 * factor), fat: Math.round(26 * factor), time: "evening" },
    ];
  }

  setStorageMap(map);
}

export const DEFAULT_FAVORITE_MEALS: FoodEntry[] = [];

export function getFavoriteMeals(): FoodEntry[] {
  if(serverMode) return Object.entries(records()).filter(([k])=>k.startsWith('favorite:')).map(([,v])=>v as FoodEntry);
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.FAVORITES);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(DEFAULT_FAVORITE_MEALS));
      return JSON.parse(JSON.stringify(DEFAULT_FAVORITE_MEALS));
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return JSON.parse(JSON.stringify(DEFAULT_FAVORITE_MEALS));
    return parsed.map(normalizeEntry).filter((e): e is FoodEntry => e !== null);
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_FAVORITE_MEALS));
  }
}

export function saveFavoriteMeal(entry: Omit<FoodEntry, "id">, originalId?:number): FoodEntry {
  const favorites = getFavoriteMeals();
  const cleanName = (typeof entry.name === "string" ? entry.name.trim() : "") || "Favorite Meal";

  const filtered = favorites.filter((f) => f.id !== originalId && f.name.toLowerCase() !== cleanName.toLowerCase());

  const newFav: FoodEntry = {
    id: originalId ?? Date.now() + Math.floor(Math.random() * 1000),
    name: cleanName,
    calories: roundDecimal(Math.max(0, Number(entry.calories) || 0)),
    protein: roundDecimal(Math.max(0, Number(entry.protein) || 0)),
    carbs: roundDecimal(Math.max(0, Number(entry.carbs) || 0)),
    fat: roundDecimal(Math.max(0, Number(entry.fat) || 0)),
    time: entry.time,
    servingSize: entry.servingSize,
    ...scaleExtras(entry),
    grams: entry.grams != null && Number.isFinite(Number(entry.grams)) ? roundDecimal(Number(entry.grams)) : undefined,
    recipe: entry.recipe,
    meal: entry.meal,
    servings: entry.servings != null && Number.isFinite(Number(entry.servings)) ? roundDecimal(Number(entry.servings)) : undefined,
    perServing: entry.perServing,
    fdcId: entry.fdcId,
    portions: entry.portions,
    barcode: entry.barcode,
  };

  if(serverMode) {
    const previous=favorites.find(f=>f.name.toLowerCase()===cleanName.toLowerCase());
    newFav.id=originalId ?? previous?.id ?? newFav.id;newFav.alias=entry.alias;
    change([["favorite:"+newFav.id,newFav]]);return newFav;
  }
  const updated = [newFav, ...filtered];
  try {
    localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(updated));
  } catch (err) {
    console.error("Failed to save favorite meal", err);
  }
  return newFav;
}

export function removeFavoriteMeal(id: number): void {
  if(serverMode) {change([["favorite:"+id,null]]);return;};
  const favorites = getFavoriteMeals();
  const updated = favorites.filter((f) => f.id !== id);
  try {
    localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(updated));
  } catch (err) {
    console.error("Failed to remove favorite meal", err);
  }
}

export function isFavoriteMeal(name: string): boolean {
  if (!name) return false;
  const favorites = getFavoriteMeals();
  const target = name.trim().toLowerCase();
  return favorites.some((f) => f.name.toLowerCase() === target);
}

export function getRecentMeals(limit: number = 8): FoodEntry[] {
  const map = getStorageMap();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const seen = new Set<string>();
  const recents: FoodEntry[] = [];

  for (let i = 0; i < 14; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateKey = formatDateKey(d);
    const dayEntries = map[dateKey] || [];

    for (const entry of dayEntries) {
      const lower = entry.name.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        recents.push(entry);
        if (recents.length >= limit) return recents;
      }
    }
  }

  return recents;
}

export interface UserDataBackup {
  exportHistory?: Record<string,string>;
  measurements?:Record<string,number>;
  goalHistory?: Record<string,Targets>;
  version: number;
  exportedAt: string;
  entries: Record<string, FoodEntry[]>;
  targets: Targets;
  healthSettings: HealthSyncSettings;
  favorites?: FoodEntry[];
}

export function exportAllUserData(): UserDataBackup {
  return {
    version: 1,
    exportHistory: serverMode ? healthExports : undefined,
    measurements:serverMode?Object.fromEntries(Object.entries(records()).filter(([k])=>/^(water|weight):/.test(k))) as Record<string,number>:undefined,
    goalHistory: serverMode ? Object.fromEntries(Object.entries(records()).filter(([key])=>key.startsWith("goal:"))) as Record<string,Targets> : undefined,
    exportedAt: new Date().toISOString(),
    entries: getStorageMap(),
    targets: getTargets(),
    healthSettings: getHealthSyncSettings(),
    favorites: getFavoriteMeals(),
  };
}

export function exportAllUserDataJSON(): string {
  return JSON.stringify(exportAllUserData(), null, 2);
}

export function importUserDataJSON(jsonString: string): boolean {
  try {
    const data = JSON.parse(jsonString);
    if (!data || typeof data !== "object") return false;

    if(serverMode) {
      if(data.version!==1 || !data.entries || typeof data.entries!=='object' || Array.isArray(data.entries)) return false;
      const batch: [string,any][]=[];
      for(const [date,items] of Object.entries(data.entries)) {
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(items)) return false;
        for(const value of items){const item=normalizeEntry(value);if(!item || !item.name.trim() || [item.calories,item.protein,item.carbs,item.fat].some(v=>v<0 || !Number.isFinite(v)) || !Number.isSafeInteger(item.id) || item.id<0) return false; batch.push([`meal:${date}:${item.id}`,item]);}
      }
      for(const v of data.favorites || []) {const f=normalizeEntry(v);if(!f || !f.name.trim() || [f.calories,f.protein,f.carbs,f.fat].some(v=>v<0 || !Number.isFinite(v)) || !Number.isSafeInteger(f.id)||f.id<0) return false;batch.push(['favorite:'+f.id,f]);}
      if(data.goalHistory && Object.keys(data.goalHistory).length) {
        for(const [key,val] of Object.entries(data.goalHistory)){if(!/^goal:\d{4}-\d{2}-\d{2}$/.test(key)) return false;batch.push([key,val]);}
      } else if(data.targets) batch.push(['goal:0001-01-01',data.targets]);
      if(data.healthSettings) batch.push(['settings',data.healthSettings]);
      for(const [meal,state] of Object.entries(data.exportHistory || {})){
        if(!/^meal:\d{4}-\d{2}-\d{2}:\d+$/.test(meal)||!['pending','confirmed'].includes(String(state)))return false;
        batch.push(['receipt:'+meal,state]);
      }
      for(const [key,goal] of batch) if(key.startsWith('goal:') &&
        (!goal || ['calories','protein','fat','carbs'].some(k=>!Number.isFinite(goal[k]) || goal[k]<0)))return false;
      for(const [k,v] of Object.entries(data.measurements || {})){if(!/^(weight:\d{4}-\d{2}-\d{2}|water:\d{4}-\d{2}-\d{2}:[a-f0-9-]{36})$/.test(k)||typeof v!=='number'||!Number.isFinite(v)||v<=0)return false;batch.push([k,v]);}
      batch.push(['onboarded',true]);change(batch);return true;
    }
    if (data.entries && typeof data.entries === "object" && !Array.isArray(data.entries)) {
      setStorageMap(normalizeStorageMap(data.entries));
    }
    if (data.targets && typeof data.targets === "object") {
      saveTargets({ ...DEFAULT_TARGETS, ...data.targets });
    }
    if (data.healthSettings && typeof data.healthSettings === "object") {
      saveHealthSyncSettings({ ...DEFAULT_HEALTH_SYNC, ...data.healthSettings });
    }
    if (Array.isArray(data.favorites)) {
      const valid = (data.favorites as unknown[]).map(normalizeEntry).filter((e): e is FoodEntry => e !== null);
      localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(valid));
    }
    return true;
  } catch (err) {
    console.error("Failed to import user data", err);
    return false;
  }
}
