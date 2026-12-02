import React from "react";
import { type NetworkEditItem } from "./networkEditQueue";
import {obsoleteFakePathConflict} from './FakePathNotice';

export function NetworkEditStatus({item, retry,compact=false}: {item?: NetworkEditItem; retry: (id:string)=>void;compact?:boolean}) {
  if (!item || item.status === "completed") return null;
  if(item.status==='failed'&&obsoleteFakePathConflict(item.message))return null;
  const error = item.status === "failed" || item.status === "unconfirmed";
  if(compact&&error)return <a className="networkEditStatus error redirectIssueMarker" href={location.pathname.replace(/^\/project-[^/]+/,'/project-logs')} aria-label="Есть уведомление. Открыть журнал проекта" title="Подробности в журнале проекта">!</a>;
  return <small className={`networkEditStatus${error ? " error" : ""}`} title={item.message} role={error ? "alert" : "status"}>
    {item.message}
    {item.status === "unconfirmed" && <button type="button" className="networkRetryLink" onClick={()=>retry(item.id)}>Проверить отправку</button>}
  </small>;
}
