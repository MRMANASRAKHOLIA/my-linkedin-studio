// Display-identity helpers — derive the signed-in user's visible name from
// their email so the UI never shows a hardcoded placeholder identity.
// Names stay truthful: we only format what the account actually is.

/** "manas.rakholia@example.com" → "Manas Rakholia" */
export function displayNameFromEmail(email?: string | null): string {
  if (!email) return "You";
  const local = email.split("@")[0]?.split("+")[0] || "";
  const words = local
    .split(/[._-]+/)
    .map((w) => w.trim())
    // Drop purely numeric segments (timestamps, ids) from addresses like
    // "ui-e2e-1796458172591".
    .filter((w) => /[a-z]/i.test(w))
    .slice(0, 4)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  return words.join(" ") || "You";
}

/** "Manas Rakholia" → "MR"; "You" → "Y" */
export function initialsFromName(name?: string | null): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "U";
  const letters = parts
    .slice(0, 2)
    .map((p) => (p.charAt(0) || "").toUpperCase())
    .filter(Boolean);
  return letters.join("") || "U";
}
