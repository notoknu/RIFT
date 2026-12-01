import React,{useEffect,useRef,useState} from 'react';
import {projectRevision} from './launch-project.js';
import {workspaceAccount} from './device-workspace.js';
export default function ProjectChanges({document,wallet=''}){
 let revision;try{revision=projectRevision(document)}catch{revision='invalid'}
 const initial=useRef(revision),[saved,Saved]=useState(null),profile=workspaceAccount(wallet);
 const dirty=revision!==initial.current&&saved?.revision!==revision||saved&&saved.profile!==profile;
 useEffect(()=>{const saved=e=>{if(e.detail?.profile===profile&&/^0x[\da-f]{64}$/.test(e.detail.revision||''))Saved(e.detail)};addEventListener('rift:project-saved',saved);return()=>removeEventListener('rift:project-saved',saved)},[profile]);
 useEffect(()=>{if(!dirty)return;const leave=e=>{e.preventDefault();e.returnValue=''};const click=e=>{const a=e.target.closest('a[href]');if(!a||a.target==='_blank'||a.hasAttribute('download')||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.defaultPrevented)return;const u=new URL(a.href,location.href);if(u.origin===location.origin&&u.pathname===location.pathname&&u.search===location.search)return;if(!confirm('This creator project has unsaved changes. Leave without saving a local snapshot?')){e.preventDefault();e.stopPropagation()}};const route=e=>{if(!confirm('This creator project has unsaved changes. Leave without saving a local snapshot?'))e.preventDefault()};addEventListener('beforeunload',leave);globalThis.document.addEventListener('click',click,true);addEventListener('rift:before-navigate',route);return()=>{removeEventListener('beforeunload',leave);globalThis.document.removeEventListener('click',click,true);removeEventListener('rift:before-navigate',route)}},[dirty]);
 return <p className="project-status" role="status">{dirty?'Unsaved project changes · save a snapshot on Project home before leaving.':saved?.revision===revision?'Current project saved locally · keep an independent backup.':'Local preparation · no new changes yet.'}</p>;
}
