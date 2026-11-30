import { useState } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import {
  exportAllUserDataJSON,
  importUserDataJSON,
  type FoodEntry,
} from "../services/storageService";
import { exportAppleHealthCSV } from "../services/appleHealthService";
import {
  healthExports,
  lastBackup,
  records,
  post,
  refresh,
  syncLabel,
} from "../services/serverSync";
import { roundDecimal } from "../utils/nutritionMath";

export default function ServerSettings({
  date,
  entries,
  close,
  setup,
}: {
  date: string;
  entries: FoodEntry[];
  close: () => void;
  setup: () => void;
}) {
  const [working, setWorking] = useState(false);
  const [preview, setPreview] = useState(false);
  const [pendingImport, setPendingImport] = useState<string | null>(null);
  const [confirmResolve, setConfirmResolve] = useState<{ meal: string; written: boolean } | null>(null);

  async function exportMeal(entry: FoodEntry) {
    setWorking(true);
    try {
      const meal = "meal:" + date + ":" + entry.id;
      const created = entry.createdAt ? new Date(entry.createdAt) : null;
      const time = created
        ? created.toTimeString().slice(0, 8)
        : { morning: "08:00:00", afternoon: "13:00:00", evening: "19:00:00" }[entry.time];
      const payload = await post("export", {
        meal,
        date: entry.createdAt || new Date(date + "T" + time).toISOString(),
      });
      payload.confirmURL = new URL("/api/confirm", location.href).href;
      await refresh();
      location.href =
        "shortcuts://run-shortcut?name=LogiCal%20Meal&input=text&text=" +
        encodeURIComponent(JSON.stringify(payload));
    } catch (e) {
      toast.error(String(e));
    } finally {
      setWorking(false);
    }
  }

  function backup() {
    const url = URL.createObjectURL(
      new Blob([exportAllUserDataJSON()], { type: "application/json" })
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "LogiCal-" + date + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function resolve(meal: string, written: boolean) {
    setConfirmResolve(null);
    try {
      await post("reconcile", { meal, written });
      await refresh();
    } catch (e) {
      toast.error(String(e));
    }
  }

  const pendingExports = Object.entries(healthExports).filter(([, s]) => s === "pending");

  return (
    <section className="absolute inset-0 z-50 bg-background text-foreground p-5 pt-12 overflow-y-auto space-y-5">
      <header className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Settings</h2>
        <button
          onClick={close}
          aria-label="Done"
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-sm font-medium transition-colors"
        >
          <X size={15} />
          <span>Done</span>
        </button>
      </header>

      <section className="rounded-2xl bg-[#141418] border border-white/10 p-4 space-y-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Server status
        </h3>
        <p className="text-sm">
          Connection · <span className="font-mono text-[#00D98A]">{syncLabel()}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          Last verified database backup ·{" "}
          {lastBackup ? new Date(lastBackup).toLocaleString() : "No successful backup reported"}
        </p>

        <div className="pt-2 border-t border-white/10">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
            Pending Apple Health exports
          </h4>
          {pendingExports.length === 0 && (
            <p className="text-sm text-muted-foreground">None pending</p>
          )}
          {pendingExports.map(([key]) => {
            const mealRecord = records()[key] as { name?: string } | undefined;
            const isConfirming = confirmResolve?.meal === key;
            return (
              <div key={key} className="py-2 space-y-2">
                <p className="text-sm">
                  {key.split(":")[1]} · {mealRecord?.name || "Deleted meal"}
                </p>
                {isConfirming ? (
                  <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 space-y-2">
                    <p className="text-xs text-muted-foreground">
                      {confirmResolve.written
                        ? "Confirm that all four values were written in Health?"
                        : "Have you checked Health and removed any partially written samples before retrying?"}
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => void resolve(key, confirmResolve.written)}
                        className="px-3 py-1.5 rounded-lg bg-[#00D98A] text-black text-xs font-semibold"
                      >
                        Confirm
                      </button>
                      <button
                        onClick={() => setConfirmResolve(null)}
                        className="px-3 py-1.5 rounded-lg bg-white/10 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button
                      onClick={() => setConfirmResolve({ meal: key, written: true })}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium"
                    >
                      Mark written
                    </button>
                    <button
                      onClick={() => setConfirmResolve({ meal: key, written: false })}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium"
                    >
                      Release for retry
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="rounded-2xl bg-[#141418] border border-white/10 p-4 space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Onboarding & Data
        </h3>
        <div className="grid gap-2.5">
          <button
            onClick={setup}
            className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-left"
          >
            Run goal setup
          </button>
          <button
            onClick={backup}
            className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-left"
          >
            Download JSON backup
          </button>
          <label className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium flex items-center justify-between cursor-pointer">
            <span>Import LogiCal backup</span>
            <input
              type="file"
              accept=".json"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setPendingImport(await f.text());
                e.target.value = "";
              }}
            />
          </label>
          {pendingImport && (
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2">
              <p className="text-xs text-muted-foreground">
                Merge this backup? Matching entry IDs and target dates will be updated.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    const ok = importUserDataJSON(pendingImport);
                    setPendingImport(null);
                    toast(ok ? "Backup queued for saving" : "Invalid backup file");
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#00D98A] text-black text-xs font-semibold"
                >
                  Merge backup
                </button>
                <button
                  onClick={() => setPendingImport(null)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <button
            onClick={() => exportAppleHealthCSV(entries, date)}
            className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-left"
          >
            Export daily CSV
          </button>
        </div>
      </div>

      <div className="rounded-2xl bg-[#141418] border border-white/10 p-4 space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Apple Health
        </h3>
        <button
          onClick={() => setPreview(!preview)}
          className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-left"
        >
          Preview meal exports for {date}
        </button>
        {preview && (
          <div className="space-y-3 pt-1">
            <p className="text-xs text-muted-foreground">
              Set up the LogiCal Meal shortcut on your iPhone. Review each meal before exporting.
            </p>
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium text-foreground">
                iPhone Shortcut setup
              </summary>
              <ol className="list-decimal pl-5 space-y-2 mt-2">
                <li>
                  Create a shortcut named LogiCal Meal. Use Get Dictionary from Input on Shortcut
                  Input.
                </li>
                <li>
                  Read date from the dictionary and use Get Dates from Input. For each meal value,
                  use Log Health Sample with that date. Map calories to Dietary Energy (kcal),
                  protein to Protein (g), carbs to Carbohydrates (g), and fat to Total Fat (g).
                </li>
                <li>
                  After all four writes, use Get Contents of URL to POST to {location.origin}
                  /api/confirm. Use a JSON body with the text field ticket set to the dictionary’s
                  ticket value.
                </li>
              </ol>
            </details>
            {!entries.length && <p className="text-sm text-muted-foreground">No meals on this date.</p>}
            {entries.map((e) => {
              const key = "meal:" + date + ":" + e.id;
              const status = healthExports[key];
              const isConfirming = confirmResolve?.meal === key;
              return (
                <article key={key} className="py-2.5 border-t border-white/10 space-y-1.5">
                  <strong className="text-sm block">{e.name}</strong>
                  <p className="text-xs font-mono text-muted-foreground">
                    {roundDecimal(e.calories)} kcal · {roundDecimal(e.protein)}g protein ·{" "}
                    {roundDecimal(e.carbs)}g carbs · {roundDecimal(e.fat)}g fat
                  </p>
                  {status === "confirmed" ? (
                    <span className="text-xs text-[#00D98A]">Export confirmed</span>
                  ) : status === "pending" ? (
                    isConfirming ? (
                      <div className="rounded-xl bg-white/5 border border-white/10 p-2.5 space-y-2">
                        <p className="text-xs text-muted-foreground">
                          {confirmResolve.written
                            ? "Confirm that all four values were written in Health?"
                            : "Have you checked Health and removed any partially written samples before retrying?"}
                        </p>
                        <div className="flex gap-2">
                          <button
                            onClick={() => void resolve(key, confirmResolve.written)}
                            className="px-3 py-1.5 rounded-lg bg-[#00D98A] text-black text-xs font-semibold"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmResolve(null)}
                            className="px-3 py-1.5 rounded-lg bg-white/10 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <span className="text-xs text-[#FFB84D] block">
                          Awaiting confirmation · Check Health
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setConfirmResolve({ meal: key, written: true })}
                            className="px-2.5 py-1 rounded-lg bg-white/10 text-xs"
                          >
                            Mark written
                          </button>
                          <button
                            onClick={() => setConfirmResolve({ meal: key, written: false })}
                            className="px-2.5 py-1 rounded-lg bg-white/10 text-xs"
                          >
                            Release for retry
                          </button>
                        </div>
                      </div>
                    )
                  ) : (
                    <button
                      disabled={working || syncLabel() !== "Saved"}
                      onClick={() => void exportMeal(e)}
                      className="px-3 py-1.5 rounded-lg bg-[#00D98A] text-black text-xs font-semibold disabled:opacity-45"
                    >
                      Export meal to Apple Health
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
