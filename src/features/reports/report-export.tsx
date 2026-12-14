"use client";

import { Download } from "lucide-react";
import { reportCsv } from "./report";
import styles from "./report-screen.module.css";

export function ReportExport({ month, unitId, rows }: { month: string; unitId?: string; rows: string[][] }) {
  function download() {
    const url = URL.createObjectURL(new Blob([reportCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    const unit = unitId?.toLowerCase().replace(/[^a-z0-9-]/g, "-");
    link.download = ["re-human-relatorio", unit, month].filter(Boolean).join("-") + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button className={styles.export} type="button" onClick={download}>
      <Download size={17} aria-hidden="true" /> Baixar CSV
    </button>
  );
}
