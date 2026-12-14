import { useSyncExternalStore } from "react";
import type { SyncIssue } from "./sheetSyncApi";

// A tiny shared list of sheet-vs-system discrepancies waiting to be seen. The sync dialog adds to it;
// <DiscrepancySnackbar /> (mounted once in the admin layout) shows it bottom-right.
export interface IssueToast extends SyncIssue {
  id: number;
}

let toasts: IssueToast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function reportIssues(issues: SyncIssue[] | undefined) {
  if (!issues || issues.length === 0) return;
  const known = new Set(toasts.map((t) => `${t.source}|${t.row_number}|${t.kind}`));
  const fresh = issues.filter((i) => !known.has(`${i.source}|${i.row_number}|${i.kind}`));
  if (fresh.length === 0) return;
  toasts = [...toasts, ...fresh.map((i) => ({ ...i, id: nextId++ }))];
  emit();
}

export function dismissIssue(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function dismissAllIssues() {
  toasts = [];
  emit();
}

export function useIssueToasts(): IssueToast[] {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => toasts,
  );
}
