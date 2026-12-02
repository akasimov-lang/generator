import React from 'react';
export type FakePathUse={path:string;project:string};
export const obsoleteFakePathConflict=(message:string)=>/Внутряк .*уже используется или зарезервирован в другой сетке этого бренда и GEO\./.test(message);
export function FakePathNotice({path,uses=[]}:{path:string;uses?:FakePathUse[]}) {
  const normalize=(s:string)=>{const value=s.trim();return (value.startsWith('/')?value:'/'+value).toLowerCase();};
  const projects=[...new Set(uses.filter(use=>normalize(use.path)===normalize(path)).map(use=>use.project))];
  if(!path.trim()||!projects.length)return null;
  return <small className="networkFakePathNotice" role="status">Такой путь есть в {projects.map((name,i)=><React.Fragment key={name}>{i?', ':''}<a href={'/project-network/'+encodeURIComponent(name)+'/'}>{name}</a></React.Fragment>)}. Сохранение доступно.</small>;
}
