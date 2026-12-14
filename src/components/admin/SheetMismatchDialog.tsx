import { AlertTriangle, ExternalLink } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "../ui/dialog";
import type { ReconcileMetric, SheetReconciliation } from "../../lib/sheetSyncApi";

const money = (v: string | number) =>
  Number(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Opened by tapping a warning KPI card: the sheet's true value, the system's, the difference, why, and where to go.
export default function SheetMismatchDialog({
  open, onOpenChange, metric, data,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  metric: ReconcileMetric | null;
  data: SheetReconciliation | null;
}) {
  if (!metric || !data) return null;
  const diff = Number(metric.difference);
  const isCount = metric.unit === "count";
  const fmt = (v: string | number) => (isCount ? Number(v).toLocaleString("en-PH", { maximumFractionDigits: 0 }) : money(v));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader className="border-b border-border">
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" /> {metric.label} differs from the sheet
          </DialogTitle>
          <DialogDescription>{data.year ? `${data.year} · compared with the ${data.year} Google Sheet` : "All years · compared with every linked Google Sheet"}</DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg border border-border p-3">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">Sheet (true value)</p>
              <p className="mt-1 text-lg font-bold text-foreground">{fmt(metric.sheet)}</p>
            </div>
            <div className="rounded-lg border border-border p-3">
              <p className="text-[10px] font-bold uppercase text-muted-foreground">System</p>
              <p className="mt-1 text-lg font-bold text-foreground">{fmt(metric.system)}</p>
            </div>
            <div className="rounded-lg border border-amber-500/60 bg-amber-500/5 p-3">
              <p className="text-[10px] font-bold uppercase text-amber-500">Difference</p>
              <p className="mt-1 text-lg font-bold text-foreground">{diff > 0 ? "+" : ""}{fmt(diff)}</p>
            </div>
          </div>

          {metric.reasons.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No single row explains this. Sync the sheet again; if the difference stays, check the sheet for typos.
            </p>
          )}

          {metric.reasons.map((reason) => (
            <div key={reason.kind} className="rounded-lg border border-border p-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-foreground">{reason.title}</p>
                {reason.kind !== "hidden" && (
                  <span className="shrink-0 text-sm font-semibold text-foreground">
                    {Number(reason.amount) > 0 ? "+" : ""}{fmt(reason.amount)}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{reason.reason}</p>

              {reason.rows.length > 0 && (
                <div className="mt-2 divide-y divide-border rounded-md border border-border">
                  {reason.rows.map((row) => (
                    <div key={`${row.sheet}-${row.row_number}`} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate text-foreground">
                          {row.row_number ? `Row ${row.row_number} · ` : ""}{row.dv_number ? `DV ${row.dv_number}` : row.saro_no || "no SARO"}{row.ors_no ? ` · ORS ${row.ors_no}` : ""}
                        </p>
                        <p className="truncate text-muted-foreground">
                          {row.sheet ? `Sheet ${row.sheet} · ` : ""}{row.date ? `dated ${row.date} · ` : ""}{money(row.amount)}
                        </p>
                      </div>
                      {row.link && (
                        <a href={row.link} target="_blank" rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-medium text-primary hover:underline">
                          Go to <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ))}
                  {reason.count > reason.rows.length && (
                    <p className="px-3 py-2 text-xs text-muted-foreground">…and {reason.count - reason.rows.length} more rows like these.</p>
                  )}
                </div>
              )}
            </div>
          ))}

          <div className="text-xs text-muted-foreground">
            Sheets compared:{" "}
            {data.sheets.map((s, i) => (
              <span key={s.link}>
                {i > 0 && " · "}
                <a href={s.link} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                  {s.label}{s.year ? ` (${s.year})` : ""}
                </a>
              </span>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
