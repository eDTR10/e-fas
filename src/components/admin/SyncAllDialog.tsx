import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, Loader2, MinusCircle, XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Button } from "../ui/button";
import { sheetSyncApi, SheetSyncResult, SheetSyncSource, SyncTable } from "../../lib/sheetSyncApi";
import { isCancelledRequest } from "../../lib/operationProgress";

// Order matters: Received SARO first (RAOD and NTCA link to it), RAOD before the
// Disbursement Tracker (DVs resolve their SARO through RAOD), and the Acctg Net
// pass last — it fills Net onto the tracker rows the DV sync just brought in.
const STEPS: { table: SyncTable; label: string }[] = [
  { table: "received_saro", label: "Received SARO" },
  { table: "raod", label: "RAOD" },
  { table: "received_ntca", label: "Received NTCA" },
  { table: "disbursement_tracker", label: "Disbursement Tracker (DV)" },
  { table: "cashiering_tracker", label: "Cashiering Tracker" },
  { table: "disbursement_tracker_net", label: "Net Amount (Acctg)" },
];

type StepState =
  | { status: "idle" }
  | { status: "skipped" }
  | { status: "running" }
  | { status: "done"; summary: string; warnings: string[] }
  | { status: "error"; message: string };

const summarize = (r: SheetSyncResult): string => {
  const x = r.result || {};
  const parts: string[] = [];
  if (x.created) parts.push(`${x.created} new`);
  if (x.updated) parts.push(`${x.updated} updated`);
  if (x.matched !== undefined) parts.push(`${x.matched} matched`);
  if (x.unmatched) parts.push(`${x.unmatched} not in tracker`);
  if (x.line_items_written) parts.push(`${x.line_items_written} line items`);
  return parts.length ? parts.join(" · ") : "Already up to date";
};

const errorText = (err: unknown): string => {
  const data = (err as { response?: { data?: { detail?: string } } })?.response?.data;
  return data?.detail || "The server couldn't finish this sync.";
};

// One button to bring every linked Google Sheet up to date, in dependency order, with a
// result per sheet. Sheets that fail don't stop the rest; Cancel (on the progress overlay)
// stops the run at the current sheet.
export function SyncAllDialog({
  open, onOpenChange, onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [sources, setSources] = useState<SheetSyncSource[] | null>(null);
  const [states, setStates] = useState<Record<string, StepState>>({});
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [stopped, setStopped] = useState(false);
  const runningRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setStates({}); setFinished(false); setStopped(false);
    setSources(null);
    sheetSyncApi.list().then(setSources).catch(() => setSources([]));
  }, [open]);

  const linked = (table: SyncTable) => (sources ?? []).filter((s) => s.table === table).length;
  const set = (table: SyncTable, state: StepState) => setStates((cur) => ({ ...cur, [table]: state }));

  const start = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setRunning(true); setFinished(false); setStopped(false); setStates({});
    try {
      for (const step of STEPS) {
        if (linked(step.table) === 0) { set(step.table, { status: "skipped" }); continue; }
        set(step.table, { status: "running" });
        try {
          const res = await sheetSyncApi.sync(step.table);
          const failed = res.sources.filter((s) => s.error);
          if (failed.length === res.sources.length && failed.length > 0) {
            set(step.table, { status: "error", message: failed.map((f) => `${f.label || "Sheet"}: ${f.error}`).join(" | ") });
          } else {
            const warnings = [...failed.map((f) => `${f.label || "Sheet"}: ${f.error}`), ...res.warnings];
            set(step.table, { status: "done", summary: summarize(res), warnings });
          }
        } catch (err) {
          if (isCancelledRequest(err)) {
            set(step.table, { status: "error", message: "Cancelled" });
            setStopped(true);
            return;
          }
          set(step.table, { status: "error", message: errorText(err) });
        }
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
      setFinished(true);
    }
  };

  const close = (next: boolean) => {
    if (running) return;
    onOpenChange(next);
    if (!next && finished) onDone();
  };

  const anyLinked = STEPS.some((s) => linked(s.table) > 0);

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-xl">
        <DialogHeader className="border-b border-border">
          <DialogTitle>Sync All Sheets</DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
          <p className="text-xs text-muted-foreground">
            Pulls every linked Google Sheet into eFAS in the right order. New rows are added and existing ones are
            updated to match the sheet. Custom Disbursement ledgers keep their own review step on their page.
          </p>

          <div className="overflow-hidden rounded-lg border border-border">
            {STEPS.map((step, idx) => {
              const state = states[step.table] ?? { status: "idle" as const };
              const count = linked(step.table);
              return (
                <div key={step.table} className="flex items-start gap-3 border-b border-border px-3 py-2.5 last:border-0">
                  <span className="mt-0.5 shrink-0">
                    {state.status === "running" && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                    {state.status === "done" && (state.warnings.length
                      ? <AlertTriangle className="h-4 w-4 text-amber-500" />
                      : <CheckCircle2 className="h-4 w-4 text-emerald-500" />)}
                    {state.status === "error" && <XCircle className="h-4 w-4 text-destructive" />}
                    {state.status === "skipped" && <MinusCircle className="h-4 w-4 text-muted-foreground" />}
                    {state.status === "idle" && <CircleDashed className="h-4 w-4 text-muted-foreground" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{idx + 1}. {step.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {state.status === "idle" && (sources === null ? "Checking…" : count ? `${count} sheet${count === 1 ? "" : "s"} linked` : "No sheet linked — will be skipped")}
                      {state.status === "running" && "Syncing…"}
                      {state.status === "skipped" && "No sheet linked — skipped"}
                      {state.status === "done" && state.summary}
                      {state.status === "error" && <span className="text-destructive">{state.message}</span>}
                    </p>
                    {state.status === "done" && state.warnings.length > 0 && (
                      <details className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                        <summary className="cursor-pointer">{state.warnings.length} warning{state.warnings.length === 1 ? "" : "s"}</summary>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {state.warnings.slice(0, 20).map((w, i) => <li key={i}>{w}</li>)}
                          {state.warnings.length > 20 && <li>…and {state.warnings.length - 20} more</li>}
                        </ul>
                      </details>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {finished && (
            <p className={`text-sm ${stopped ? "text-amber-700 dark:text-amber-300" : "text-foreground"}`}>
              {stopped
                ? "Stopped. Sheets after the cancelled one were not synced; the cancelled one may still finish on the server."
                : "Finished. Close this to refresh the dashboard."}
            </p>
          )}
        </div>

        <DialogFooter className="justify-end gap-2 border-t border-border">
          {finished ? (
            <>
              <Button variant="outline" className="text-foreground" onClick={start} disabled={running}>Run again</Button>
              <Button onClick={() => close(false)} disabled={running}>Done</Button>
            </>
          ) : (
            <>
              <Button variant="outline" className="text-foreground" onClick={() => close(false)} disabled={running}>Cancel</Button>
              <Button onClick={start} disabled={running || sources === null || !anyLinked}>
                {running ? "Syncing…" : "Start sync"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
