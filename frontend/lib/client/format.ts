/**
 * Gap 12: One display helper for complaint IDs.
 * If an ID already starts with "NP-", show as is; otherwise show "NP-" + first 6 chars uppercased.
 */
export function formatComplaintId(id: string): string {
  if (/^NP-/i.test(id)) {
    return id.toUpperCase();
  }
  return `NP-${id.slice(0, 6).toUpperCase()}`;
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
