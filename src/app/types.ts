import type { MealPeriod } from "./services/storageService";

import type {Extras} from "./services/nutrients";
export type Screen = "foods" | "dashboard" | "goals" | "analytics";

import type {PortionInfo} from "./services/portions";
export interface ScanMetadata {
  barcode: string;
  brand?: string;
  imageUrl?: string;
  confidence: "high" | "medium" | "fallback";
}

export interface ModalMacros extends Extras, PortionInfo {
  barcode?:string;
  grams?:number;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  alias?: string;
  servingSize?: string;
  time: MealPeriod;
}
