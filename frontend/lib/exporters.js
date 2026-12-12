// Client-side exports of a result: Excel, CSV, JSON.

const ILLEGAL = /[\\/?*[\]:]/g;

/** Excel sheet names: max 31 chars, none of \ / ? * [ ] :, unique, not blank. */
export function sheetNames(names) {
  const used = new Set();
  return names.map((raw, i) => {
    let base = String(raw || `Table ${i + 1}`).replace(ILLEGAL, ' ').replace(/^'+|'+$/g, '').replace(/\s+/g, ' ').trim() || `Table ${i + 1}`;
    base = base.slice(0, 31);
    let name = base;
    let n = 2;
    while (used.has(name.toLowerCase())) {
      const suffix = ` (${n++})`;
      name = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

export function baseName(result) {
  const raw = result?.meta?.file_name || result?.title || 'extraction';
  return String(raw).replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'extraction';
}

function save(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // revoking at once cancels the download in some browsers
}

function fieldRows(result) {
  return (result.key_value_pairs || []).map((p) => ({
    Field: p.field_label || '',
    Value: p.normalized_value || p.value || '',
    Type: p.value_type || '',
    Confidence: p.confidence || '',
    Evidence: p.source_text || '',
  }));
}

export async function exportExcel(result) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const tables = result.tables || [];
  const names = sheetNames(['Fields', ...tables.map((t) => t.table_name)]);
  const fields = fieldRows(result);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(fields.length ? fields : [{ Note: 'No fields were extracted.' }]), names[0]);
  tables.forEach((t, i) => {
    const rows = t.rows?.length ? t.rows : [{ Note: 'No rows.' }];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows, { header: t.rows?.length ? t.columns : undefined }), names[i + 1]);
  });
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  save(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${baseName(result)}.xlsx`);
}

const csvCell = (v) => {
  const s = String(v ?? '');
  // Guard against spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(columns, rows) {
  return [columns.map(csvCell).join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\r\n');
}

export function exportCsv(result) {
  const parts = [];
  const fields = fieldRows(result);
  if (fields.length) parts.push(toCsv(['Field', 'Value', 'Type', 'Confidence', 'Evidence'], fields));
  (result.tables || []).forEach((t) => {
    parts.push(`${csvCell(t.table_name)}\r\n${toCsv(t.columns || [], t.rows || [])}`);
  });
  save(new Blob(['﻿' + parts.join('\r\n\r\n')], { type: 'text/csv;charset=utf-8' }), `${baseName(result)}.csv`);
}

export function exportJson(result) {
  save(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }), `${baseName(result)}.json`);
}
