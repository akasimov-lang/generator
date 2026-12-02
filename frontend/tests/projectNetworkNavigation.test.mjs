import assert from 'node:assert/strict';
import {test} from 'node:test';
import {projectNetworkPathname,replaceLegacyNetworkRoute} from '../src/projectNetworkNavigation.ts';

test('old project redirects bookmark resolves to the complete network workspace',()=>{
 assert.equal(projectNetworkPathname('/project-redirects/lemoncasino-login.pl/'),'/project-network/lemoncasino-login.pl/');
 assert.equal(projectNetworkPathname('/project-redirects'),'/project-network');
});

test('legacy redirect route keeps encoded project name and exact slash',()=>{
 assert.equal(projectNetworkPathname('/project-redirects/Casino%20%C4%8Cesko'),'/project-network/Casino%20%C4%8Cesko');
});

test('migration replaces current history entry and retains query, hash and saved history state',()=>{
 const state={returnPath:'/sites?geo=PL',scroll:520},calls=[];
 const history={state,replaceState:(...args)=>calls.push(args)};
 const next=replaceLegacyNetworkRoute({pathname:'/project-redirects/example.test/',search:'?redirect-schema=1&pilotReturn=%2Fauto-reglue',hash:'#operations'},history);
 assert.equal(next,'/project-network/example.test/');
 assert.deepEqual(calls,[[state,'','/project-network/example.test/?redirect-schema=1&pilotReturn=%2Fauto-reglue#operations']]);
});

test('normal network routes and similarly named unrelated paths are unchanged',()=>{
 const history={state:null,replaceState:()=>assert.fail('unrelated route must not be changed')};
 assert.equal(replaceLegacyNetworkRoute({pathname:'/project-network/example.test/',search:'',hash:''},history),'/project-network/example.test/');
 assert.equal(projectNetworkPathname('/project-redirects-report/example.test/'),'/project-redirects-report/example.test/');
});
