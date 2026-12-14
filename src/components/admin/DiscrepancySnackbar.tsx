import { useState } from "react";
import { AlertTriangle, ExternalLink, X } from "lucide-react";
import { dismissAllIssues, dismissIssue, useIssueToasts } from "../../lib/issueToasts";

const MAX_SHOWN = 3;

// Bottom-right warning shown when a sync finds a value that makes the system differ from the sheet.
// Clicking a warning opens that exact row in the Google Sheet so it can be corrected there.
export default function DiscrepancySnackbar() {
  const toasts = useIssueToasts();
  const [expanded, setExpanded] = useState(false);
  if (toasts.length === 0) return null;
  const shown = expanded ? toasts : toasts.slice(0, MAX_SHOWN);

  return (
    <div className="fixed bottom-4 right-4 z-[100] flex w-[380px] max-w-[calc(100vw-2rem)] flex-col gap-2" role="status" aria-live="polite">
      {shown.map((t) => (
        <div key={t.id} className="rounded-xl border border-amber-500/50 bg-card p-3 shadow-lg">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground">Sheet and system values differ</p>
              <p className="mt-0.5 text-xs text-foreground">{t.title}</p>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{t.reason}</p>
              {(t.saro_no || t.ors_no) && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t.saro_no && <>SARO {t.saro_no}</>}{t.saro_no && t.ors_no && " · "}{t.ors_no && <>ORS {t.ors_no}</>}
                </p>
              )}
              {t.link && (
                <a
                  href={t.link}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <ExternalLink className="h-3 w-3" /> Open row {t.row_number} in the sheet
                </a>
              )}
            </div>
            <button onClick={() => dismissIssue(t.id)} className="text-muted-foreground hover:text-foreground" aria-label="Dismiss">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
      {toasts.length > MAX_SHOWN && (
        <div className="flex justify-between text-[11px]">
          <button onClick={() => setExpanded((v) => !v)} className="rounded bg-card/90 px-2 py-1 text-muted-foreground hover:text-foreground border border-border">
            {expanded ? "Show fewer" : `Show all ${toasts.length}`}
          </button>
          <button onClick={dismissAllIssues} className="rounded bg-card/90 px-2 py-1 text-muted-foreground hover:text-foreground border border-border">
            Dismiss all
          </button>
        </div>
      )}
    </div>
  );
}
