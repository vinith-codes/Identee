// (14 Dec 2026) One CSV cell, quoted, and made safe for Excel / Google Sheets: a value starting with = + - @ (or a
// tab / line break) was run as a formula when the file was opened. Such a value now starts with ' so it stays text.
export const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

export const csvText = (rows) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
