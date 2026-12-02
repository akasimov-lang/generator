import React from "react";
import "./styles/network-settings.css";

/** The full failure stays in the project journal and operation receipts. */
export function NetworkSettingsIssue({journalHref, label}: {journalHref: string; label: string}) {
  return <a className="networkSettingsIssue" href={journalHref}
    aria-label={`${label}: есть ошибка. Открыть журнал проекта`}
    title="Подробности в журнале проекта">!</a>;
}
