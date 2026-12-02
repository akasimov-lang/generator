import React from 'react';
import {createRoot} from 'react-dom/client';
import {ProjectNetworkTab} from '../src/ProjectNetworkTab';
import {ProjectShowcaseScope} from '../src/ProjectShowcaseScope';
import {ShowcaseHistory} from '../src/AutomaticActions';
import {ShowcaseBrands} from '../src/ShowcaseBrands';
import {ProjectInterlinking} from '../src/ProjectInterlinking';
import {projectType} from '../src/projectTypeFilter';
import {replaceLegacyNetworkRoute} from '../src/projectNetworkNavigation';
import '../src/styles/global.css';
import '../src/styles/branding.css';
window.calls=[];
replaceLegacyNetworkRoute(location,history);
async function api(path,options){window.calls.push({path,method:options?.method||'GET'});if(path.endsWith('/interlinking'))return{complete:true,internal_count:3,linked_from_home:3,linked_to_home:3,message:'Перелинковка выполнена.',showcase:{count:5,brands:['A','B']}};if(path.endsWith('/showcase/history'))return{items:[{id:'one',title:'Проверка витрины',status:'completed',created_at:'2026-12-02T10:00:00Z',actor:'test',message:'Историческая запись сохранена.',confirmed:true,changes:[]}]};if(path.endsWith('/showcase'))return{revision:'fixture',rows:[],count:0,source:'fixture',message:'Карточек пока нет.'};throw Error(path);}
function Fixture(){const[site,setSite]=React.useState({id:'fixture',name:'example.test',site_type:'monobrand',brand:'Общие ключи'});return <main style={{padding:24,maxWidth:1200,margin:'auto'}}><div><button onClick={()=>setSite({...site,site_type:'monobrand'})}>Монобренд</button><button onClick={()=>setSite({...site,site_type:'general'})}>Общие ключи</button></div><nav className="workspaceTabs" aria-label="Вкладки проекта"><ProjectNetworkTab href="/project-network/example.test/" active onClick={()=>{}}/><a className="tabButton" href="#content">Контент и публикация</a></nav><h2>Сетка и переклей</h2><div className="projectUpdatedAt"><ProjectInterlinking siteId={site.id} api={api} generalSite={projectType(site)==='general'} refreshToken={0}/></div><ProjectShowcaseScope site={site}><ShowcaseBrands siteId={site.id} api={api}/><ShowcaseHistory siteId={site.id} api={api}/></ProjectShowcaseScope><section className="networkSection"><h3>История операций</h3><p>Ручной переклей и операции сетки сохранены.</p></section></main>}
createRoot(document.getElementById('root')).render(<Fixture/>);
