import React from 'react';
import {Save} from 'lucide-react';
import type {SaveState} from './SaveIndicator';

export type RedirectSaveFeedback={state:SaveState;detail:string};
export function RedirectSectionSaveStatus({state,detail}:RedirectSaveFeedback) {
  if(state==='error')return <a className="redirectSectionSaveStatus error redirectIssueMarker" href={location.pathname.replace(/^\/project-[^/]+/,'/project-logs')} aria-label="Есть уведомление. Открыть журнал проекта" title="Подробности в журнале проекта">!</a>;
  const text=state==='saving'?'Сохраняем…':state==='saved'?'Сохранено':'Есть изменения';
  return <span className={`redirectSectionSaveStatus ${state}`} role="status" aria-live="polite" title={detail} aria-label={`${text}. ${detail}`}><Save size={14} strokeWidth={1.8} aria-hidden="true"/><span>{text}</span></span>;
}
