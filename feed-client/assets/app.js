/* Feed Client : grille de validation (reprise de l'artefact Claude, branchée sur WordPress). */
(() => {
"use strict";
const host = document.getElementById("fc-app");
const bootEl = document.getElementById("fc-boot");
if (!host || !bootEl) return;
let root = host.shadowRoot;
if (!root) { // navigateurs sans Shadow DOM déclaratif
  const tpl = host.querySelector("template");
  root = host.attachShadow({ mode: "open" });
  if (tpl) { root.appendChild(tpl.content.cloneNode(true)); tpl.remove(); }
}
const BOOT = JSON.parse(bootEl.textContent);

const MONTHS=["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const MONTHS_FULL=["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const WD=["dim.","lun.","mar.","mer.","jeu.","ven.","sam."];
const $=id=>root.getElementById(id);
const $$=sel=>root.querySelectorAll(sel);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const SVG={
  reel:'<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-label="Reel"><path d="M8 5.5v13l11-6.5z"/></svg>',
  carousel:'<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-label="Carrousel"><path d="M7 3h11a3 3 0 0 1 3 3v11h-2V6a1 1 0 0 0-1-1H7z"/><rect x="3" y="7" width="14" height="14" rx="2.5"/></svg>',
  folder:'<svg class="ico folder-ico" viewBox="0 0 30 26" aria-hidden="true"><path d="M2 5a3 3 0 0 1 3-3h7l3 3h10a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="var(--folder)"/><path d="M2 9h26v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#f4cd6b"/></svg>',
  folderBig:'<svg viewBox="0 0 30 26" aria-hidden="true"><path d="M2 5a3 3 0 0 1 3-3h7l3 3h10a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="var(--folder)"/><path d="M2 9h26v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#f4cd6b"/></svg>'
};
const GLYPH={
  carousel:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 3h11a3 3 0 0 1 3 3v11h-2V6a1 1 0 0 0-1-1H7z"/><rect x="3" y="7" width="14" height="14" rx="2.5"/></svg>',
  reel:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>'
};
const dateOf=s=>{const [y,m,d]=String(s||"").split("-").map(Number);return y?new Date(y,m-1,d):null;};
const label=s=>{const d=dateOf(s);return d?WD[d.getDay()]+" "+d.getDate()+" "+MONTHS[d.getMonth()]:"Sans date";};
const longLabel=s=>{const d=dateOf(s);return d?["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"][d.getDay()]+" "+d.getDate()+" "+MONTHS_FULL[d.getMonth()]:"Sans date";};
const when=t=>new Date(t).toLocaleString("fr-FR",{day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"});
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const fullUrl=m=>m?(m.preview||m.full||null):null;
const thumbUrl=m=>m?(m.preview||m.thumb||m.full||null):null;

/* ---------- état ---------- */
const canManage=!!BOOT.user.manage, canArrange=!!BOOT.user.arrange;
let tiles=BOOT.state.tiles||[], reviews=BOOT.state.reviews||{}, settings=BOOT.state.settings||{};
let version=BOOT.state.version||0;
const now=new Date(), thisMonth=now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0");
const MKEY="fc-month-"+BOOT.feedId;
let month=store.get(MKEY)||thisMonth;
const clientLabel=()=>settings.clientLabel||"Géré côté client";
const monthOf=t=>String(t.date||"").slice(0,7);
const feed=()=>[...tiles].sort((a,b)=>monthOf(b).localeCompare(monthOf(a))||a.pos-b.pos);
const inMonth=m=>feed().filter(t=>monthOf(t)===m);
const monthName=m=>{const [y,mm]=m.split("-").map(Number);const n=MONTHS_FULL[mm-1]||"";return n?n[0].toUpperCase()+n.slice(1)+" "+y:m;};
function months(){
  const set=new Set([...(settings.months||[]),...tiles.map(monthOf).filter(Boolean)]);
  return [...set].sort();
}

/* ---------- échanges avec WordPress ---------- */
function apiUrl(path,query){
  let u=BOOT.rest+path;
  if(query)u+=(u.includes("?")?"&":"?")+new URLSearchParams(query);
  return u;
}
async function api(path,{method="POST",body,form,query}={}){
  const opt={method,credentials:"same-origin",headers:{"X-WP-Nonce":BOOT.nonce,"Accept":"application/json"}};
  if(form)opt.body=form;
  else if(body!==undefined){opt.headers["Content-Type"]="application/json";opt.body=JSON.stringify(body);}
  let r;
  try{r=await fetch(apiUrl(path,query),opt);}catch(e){throw {code:"network"};}
  let data=null; try{data=await r.json();}catch(e){}
  if(!r.ok)throw {code:(data&&data.code)||("http_"+r.status),status:r.status,message:data&&data.message};
  return data;
}
let expired=false;
function errMsg(e){
  const c=e&&e.code;
  if(c==="rest_cookie_invalid_nonce"||c==="rest_not_logged_in"||(e&&e.status===401)){expired=true;return"Ta session a expiré : recharge la page pour continuer.";}
  if(c==="network")return"Connexion perdue. Vérifie ta connexion internet puis réessaie.";
  if(c==="too_large")return"Fichier trop lourd, même réduit.";
  if(c==="fc_forbidden")return"Ton accès ne permet pas cette action.";
  if(c==="fc_not_found")return(e.message||"Élément introuvable.");
  if(e&&e.message&&/^fc_/.test(c||""))return e.message;
  return"L'enregistrement a échoué. Réessaie dans un instant.";
}
// Les écritures passent l'une après l'autre : l'ordre est respecté et l'affichage reste cohérent.
let queue=Promise.resolve(), pending=0, stale=false;
function write(fn){
  pending++;
  const p=queue.then(fn).then(res=>{
    if(res&&typeof res.version==="number"){ if(res.version===version+1)version=res.version; else stale=true; }
    return res;
  }).catch(e=>{setStatus(errMsg(e),true);stale=true;return null;})
    .finally(()=>{pending--;if(!pending&&stale){stale=false;refresh();}});
  queue=p;
  return p;
}
// Mise à jour discrète : toutes les 10 s, seulement si la page est visible et si quelque chose a changé.
let refreshing=false;
async function refresh(){
  if(refreshing||pending||expired||dragId)return;
  refreshing=true;
  try{
    const d=await api("feeds/"+BOOT.feedId,{method:"GET",query:{since:version}});
    if(d&&d.changed&&!pending&&!dragId){
      version=d.version; tiles=d.tiles||[]; reviews=Array.isArray(d.reviews)?{}:(d.reviews||{}); settings=d.settings||{};
      applySettings(); render();
    }
  }catch(e){ if(e&&(e.status===401||e.status===403||e.code==="rest_cookie_invalid_nonce"))setStatus(errMsg({code:"rest_cookie_invalid_nonce"}),true); }
  finally{refreshing=false;}
}
setInterval(()=>{if(!document.hidden)refresh();},10000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
window.addEventListener("focus",()=>refresh());

/* ---------- barre du haut ---------- */
function renderAppbar(){
  const L=[], R=[];
  if(BOOT.site)L.push(`<a href="${esc(BOOT.site.url)}">← ${esc(BOOT.site.name)}</a>`);
  if(BOOT.feeds.length>1)L.push(`<label>Feed <select id="feedSel">${BOOT.feeds.map(f=>`<option value="${esc(f.url)}" ${f.id===BOOT.feedId?"selected":""}>${esc(f.name)}</option>`).join("")}</select></label>`);
  R.push(`<span class="who">${esc(BOOT.user.name)}</span>`);
  if(BOOT.admin)R.push(`<a href="${esc(BOOT.admin)}">Réglages du feed</a>`);
  R.push(`<a href="${esc(BOOT.logout)}">Se déconnecter</a>`);
  $("appbarL").innerHTML=L.join(""); $("appbarR").innerHTML=R.join("");
  const fs=$("feedSel"); if(fs)fs.onchange=()=>{location.href=fs.value;};
}

/* ---------- mois ---------- */
function renderTabs(){
  const ms=months(); if(!ms.includes(month)&&ms.length)month=ms[ms.length-1];
  $("tabs").innerHTML='<span class="hint">Aller à</span>'+ms.map(m=>`<button class="tab" type="button" data-m="${m}" aria-pressed="${m===month}">${esc(monthName(m))}</button>`).join("")
    +(canManage?'<button class="tab add" id="addmonth" type="button">+ Ajouter un mois</button>':"");
  $("tabs").querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{month=b.dataset.m;store.set(MKEY,month);renderTabs();jumpTo(month);});
  $("timeline").innerHTML=[...ms].reverse().map(m=>{
    const todo=tiles.filter(t=>monthOf(t)===m&&stateOf(t)==="todo").length;
    return `<button class="tl-item" type="button" data-m="${m}" aria-current="${m===spyMonth}"><span>${esc(monthName(m))}${todo?`<small>${todo} à valider</small>`:""}</span><span class="dot"></span>${todo?'<span class="td" aria-hidden="true"></span>':""}</button>`;
  }).join("");
  $("timeline").querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{month=b.dataset.m;store.set(MKEY,month);spyMonth=month;markTimeline();jumpTo(month);});
  const am=$("addmonth"); if(am)am.onclick=()=>{
    const last=ms[ms.length-1]||month; let [y,mm]=last.split("-").map(Number); if(ms.length){mm++; if(mm>12){mm=1;y++;}}
    const nm=y+"-"+String(mm).padStart(2,"0"); month=nm; store.set(MKEY,month);
    saveSetting({months:[...new Set([...(settings.months||[]),nm])].sort()}); render();
    setStatus(monthName(nm)+" ajouté. Clique sur « Ajouter une case » pour créer ses publications.");
  };
}
let spyMonth=null, spyTick=false;
function markTimeline(){$$(".tl-item").forEach(b=>b.setAttribute("aria-current",String(b.dataset.m===spyMonth)));}
const seen=new Set();
const io="IntersectionObserver" in window?new IntersectionObserver(es=>{
  es.forEach(e=>{if(e.isIntersecting)seen.add(e.target);else seen.delete(e.target);});
  const first=[...$$(".tile")].find(el=>seen.has(el));
  if(first&&first.dataset.month!==spyMonth){spyMonth=first.dataset.month;markTimeline();}
},{threshold:0.4}):null;
function watchTiles(){if(!io)return;io.disconnect();seen.clear();$$(".tile").forEach(el=>io.observe(el));}
function spy(){
  spyTick=false; if(io&&seen.size)return;
  const firsts=[...$$(".tile .mchip")].map(c=>c.closest(".tile"));
  if(!firsts.length)return;
  let cur=firsts[0].dataset.month;
  firsts.forEach(el=>{if(el.getBoundingClientRect().top<=window.innerHeight*0.35)cur=el.dataset.month;});
  if(cur!==spyMonth){spyMonth=cur;markTimeline();}
}
window.addEventListener("scroll",()=>{if(!spyTick){spyTick=true;requestAnimationFrame(spy);}},{passive:true});
function jumpTo(m){
  const el=root.querySelector('.tile[data-month="'+m+'"]');
  if(!el){setStatus("Aucune publication en "+monthName(m).toLowerCase()+" pour l'instant."+(canManage?" Clique sur « Ajouter une case ».":""));return;}
  el.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
  root.querySelectorAll('.tile[data-month="'+m+'"]').forEach(x=>{x.classList.remove("flash");void x.offsetWidth;x.classList.add("flash");});
}
const busy=new Set();
function setStatus(msg,err){const s=$("status");s.className="status"+(err?" err":"");s.textContent=msg||"";}

/* ---------- grille ---------- */
function formatOf(t){if(t.format)return t.format;if(t.media&&t.media.type==="video")return"reel";return null;}
function stateOf(t){if(t.kind==="client")return null;const r=reviews[t.id]||{};if(r.validated)return"ok";if(r.changes)return"fix";return fullUrl(t.media)?"todo":null;}
function imgTag(m,i,cls){
  if(m.preview)return `<img alt=""${cls?` class="${cls}"`:""} src="${esc(m.preview)}">`;
  const srcset=m.thumb&&m.thumb!==m.full?` srcset="${esc(m.thumb)} ${m.tw||640}w, ${esc(m.full)} ${m.w||1440}w" sizes="(max-width: 967px) 33vw, 311px"`:"";
  return `<img alt="" src="${esc(m.thumb||m.full)}"${srcset} loading="${i<9?"eager":"lazy"}" decoding="async">`;
}
function renderTodo(){
  const fmt={carousel:"Carrousel",single:"Image unique",reel:"Reel"};
  const list=todoList();
  $("todoCount").textContent=list.length;
  $("todoList").innerHTML=list.length?list.map(t=>`<li><button class="todo-item" type="button" data-id="${t.id}"><img alt="" src="${esc(thumbUrl(t.media))}" loading="lazy" decoding="async"><span class="tx"><b>${esc(t.subject)}</b><span>${esc(longLabel(t.date))}${fmt[formatOf(t)]?" · "+fmt[formatOf(t)]:""}</span></span></button></li>`).join("")
    :'<li class="todo-empty">Rien à valider pour l\'instant.</li>';
  $("todoList").querySelectorAll(".todo-item").forEach(b=>b.onclick=()=>openSheet(b.dataset.id));
}
const todoList=()=>tiles.filter(t=>stateOf(t)==="todo").sort((a,b)=>String(a.date).localeCompare(String(b.date)));
function stats(){
  const n=s=>tiles.filter(t=>stateOf(t)===s).length;
  $("stats").innerHTML=`<li><b>${n("todo")}</b><span>à valider</span></li><li><b>${n("fix")}</b><span>à modifier</span></li><li><b>${n("ok")}</b><span>validées</span></li>`;
}
function linkInfo(t){
  const f=formatOf(t);
  if(f==="carousel")return{label:"Voir le carrousel",lab:"Lien du carrousel",ph:"Colle le lien du carrousel (dossier Drive)",small:`<span class="linkchip">${GLYPH.carousel}</span>`,big:`<span class="linkchip big">${GLYPH.carousel}</span>`};
  if(f==="reel")return{label:"Voir la vidéo",lab:"Lien de la vidéo",ph:"Colle le lien de la vidéo",small:`<span class="linkchip">${GLYPH.reel}</span>`,big:`<span class="linkchip big">${GLYPH.reel}</span>`};
  return{label:"Ouvrir le dossier",lab:"Dossier du contenu",ph:"Colle le lien du dossier Drive",small:SVG.folder,big:SVG.folderBig};
}
function tileInner(t,i){
  const r=reviews[t.id]||{}, has=!!fullUrl(t.media);
  let body;
  if(has) body=imgTag(t.media,i);
  else if(t.kind==="client") body=`<div class="ph"><span class="kicker">${esc(clientLabel())}</span><span class="subj">${esc(t.subject)}</span></div>`;
  else body=`<div class="ph"><span class="subj">${esc(t.subject)}</span>${canArrange?"<span>Dépose une image ou une vidéo</span>":"<span>À venir</span>"}</div>`;
  const li=linkInfo(t);
  const left=(has&&t.kind==="client"?`<span class="ctag">${esc(clientLabel())}</span>`:"")+(t.folder?`<a class="folder-link" href="${esc(t.folder)}" target="_blank" rel="noopener" title="${li.label}" aria-label="${li.label}">${li.small}</a>`:"");
  const st=stateOf(t);
  const big=st==="ok"?'<span class="stamp ok"><i>✓</i>Validé</span>':st==="fix"?'<span class="stamp fix"><i>✎</i>À modifier</span>':st==="todo"?'<span class="stamp todo"><i></i>À valider</span>':"";
  const right=(r.remark&&t.kind!=="client"?'<span class="pill note">Remarque</span>':"")+(formatOf(t)==="reel"?SVG.reel:formatOf(t)==="carousel"?SVG.carousel:"");
  return body+big+`<div class="marks"><span class="l">${left}</span><span class="r">${right}</span></div><span class="date"><b>${esc(label(t.date))}</b><small>${esc(t.subject)}</small></span>`+(busy.has(t.id)?'<div class="busy"><span class="spin"></span>Envoi…</div>':"");
}
function render(){
  renderTabs();
  const g=$("grid"), frag=document.createDocumentFragment();
  const list=feed(); let prevM=null;
  list.forEach((t,i)=>{
    const m=monthOf(t), firstOfMonth=m!==prevM; prevM=m;
    const el=document.createElement("div");
    const st=stateOf(t), has=!!fullUrl(t.media);
    el.className="tile"+(has?(t.kind==="client"?" client-img":""):t.kind==="client"?" client":" empty")+(st==="ok"?" done":"");
    el.tabIndex=0; el.setAttribute("role","button"); el.dataset.id=t.id; el.dataset.month=m;
    el.setAttribute("aria-label",longLabel(t.date)+", "+t.subject+({ok:", validé",fix:", à modifier",todo:", à valider"}[st]||""));
    el.innerHTML=tileInner(t,i)+(firstOfMonth?`<span class="mchip">${esc(monthName(m))}</span>`:"");
    el.addEventListener("click",e=>{if(e.target.closest(".folder-link"))return;openSheet(t.id);});
    el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openSheet(t.id);}});
    if(canArrange)wireDnD(el,t);
    frag.appendChild(el);
  });
  g.replaceChildren(frag);
  if(!list.length)g.innerHTML='<p class="hint" style="grid-column:1/-1">Aucune publication pour l\'instant.'+(canManage?" Ajoute une case pour commencer.":"")+'</p>';
  stats(); renderTodo(); watchTiles(); requestAnimationFrame(spy);
  if($("dlg").open&&openId)fillSheet(openId,true);
}

/* ---------- glisser-déposer ---------- */
let dragId=null;
const hasFiles=e=>e.dataTransfer&&Array.from(e.dataTransfer.types||[]).includes("Files");
function wireDnD(el,t){
  el.draggable=true;
  el.addEventListener("dragstart",e=>{dragId=t.id;el.classList.add("dragging");e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",t.id);});
  el.addEventListener("dragend",()=>{dragId=null;el.classList.remove("dragging");$$(".drag-over,.file-over").forEach(x=>x.classList.remove("drag-over","file-over"));});
  el.addEventListener("dragover",e=>{
    if(hasFiles(e)){e.preventDefault();e.dataTransfer.dropEffect="copy";el.classList.add("file-over");}
    else if(dragId&&dragId!==t.id){e.preventDefault();e.dataTransfer.dropEffect="move";el.classList.add("drag-over");}
  });
  el.addEventListener("dragleave",()=>el.classList.remove("drag-over","file-over"));
  el.addEventListener("drop",e=>{
    e.preventDefault(); el.classList.remove("drag-over","file-over");
    if(hasFiles(e)){const f=e.dataTransfer.files[0];if(f)attachFile(t.id,f);return;}
    if(dragId&&dragId!==t.id)moveTile(dragId,t.id);
  });
}
// Empêche le navigateur d'ouvrir un fichier lâché à côté d'une case
window.addEventListener("dragover",e=>{if(hasFiles(e))e.preventDefault();});
window.addEventListener("drop",e=>{if(hasFiles(e))e.preventDefault();});

const putTile=nt=>{if(!nt)return;const i=tiles.findIndex(x=>x.id===nt.id);if(i<0)tiles.push(nt);else tiles[i]=nt;};
async function moveTile(fromId,toId){
  const a=tiles.find(x=>x.id===fromId), b=tiles.find(x=>x.id===toId);
  if(!a||!b)return;
  if(monthOf(a)!==monthOf(b)){setStatus("Pour passer une publication à un autre mois, change sa date dans sa fiche.",true);return;}
  const v=inMonth(monthOf(a)), from=v.findIndex(x=>x.id===fromId), to=v.findIndex(x=>x.id===toId);
  const rest=v.filter(x=>x.id!==fromId), idx=rest.findIndex(x=>x.id===toId);
  const insertAt=from<to?idx+1:idx; // vers le bas : après la cible ; vers le haut : avant
  const prev=rest[insertAt-1], next=rest[insertAt];
  const pos=prev&&next?(prev.pos+next.pos)/2:prev?prev.pos+1:next?next.pos-1:0;
  tiles=tiles.map(x=>x.id===fromId?{...x,pos}:x); render();
  const res=await write(()=>api("tiles/"+fromId,{body:{pos}}));
  if(res&&res.tile){putTile(res.tile);}
}

/* ---------- visuels ---------- */
function canvasJpeg(src,w,h,maxW){
  const s=Math.min(1,maxW/w), c=document.createElement("canvas");
  c.width=Math.round(w*s); c.height=Math.round(h*s);
  const x=c.getContext("2d"); x.fillStyle="#ffffff"; x.fillRect(0,0,c.width,c.height); x.drawImage(src,0,0,c.width,c.height);
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error("conversion")),"image/jpeg",.86));
}
function imageToJpeg(file){
  return new Promise((res,rej)=>{const u=URL.createObjectURL(file),img=new Image();
    img.onload=()=>{canvasJpeg(img,img.naturalWidth,img.naturalHeight,1440).then(res,rej).finally(()=>URL.revokeObjectURL(u));};
    img.onerror=()=>{URL.revokeObjectURL(u);rej(new Error("image illisible"));}; img.src=u;});
}
function videoFrame(file){
  return new Promise((res,rej)=>{
    const u=URL.createObjectURL(file), v=document.createElement("video");
    v.muted=true; v.playsInline=true; v.preload="auto";
    const fail=()=>{URL.revokeObjectURL(u);rej(new Error("vidéo illisible"));};
    const t=setTimeout(fail,20000);
    v.onerror=()=>{clearTimeout(t);fail();};
    v.onloadedmetadata=()=>{v.currentTime=Math.min(1,(v.duration||2)/3);};
    v.onseeked=()=>{clearTimeout(t);canvasJpeg(v,v.videoWidth,v.videoHeight,1080).then(b=>{URL.revokeObjectURL(u);res(b);},fail);};
    v.src=u;
  });
}
const preload=url=>new Promise(r=>{const i=new Image();i.onload=i.onerror=()=>r();i.src=url;setTimeout(r,8000);});
async function attachFile(id,file){
  if(!canArrange){setStatus("Ton accès ne permet pas d'ajouter des visuels.",true);return;}
  const isVid=/^video\//.test(file.type)||/\.(mov|mp4|m4v|webm)$/i.test(file.name);
  const isImg=/^image\//.test(file.type);
  if(!isVid&&!isImg){setStatus("« "+file.name+" » n'est ni une image ni une vidéo.",true);return;}
  busy.add(id); render();
  let blob, local=null;
  try{blob=isVid?await videoFrame(file):await imageToJpeg(file);}
  catch(e){
    busy.delete(id); render();
    setStatus(e&&e.message==="vidéo illisible"?"Ce navigateur ne peut pas lire cette vidéo. Exporte-la en MP4 ou dépose plutôt une image de couverture.":"Cette image n'a pas pu être lue. Essaie en JPG ou PNG.",true);
    return;
  }
  // Aperçu immédiat pendant l'envoi
  const t=tiles.find(x=>x.id===id), before=t&&t.media;
  local=URL.createObjectURL(blob);
  if(t){t.media={preview:local,type:isVid?"video":"image",name:file.name};render();}
  const form=new FormData(); form.append("file",blob,"visuel.jpg"); form.append("type",isVid?"video":"image"); form.append("name",file.name);
  const res=await write(()=>api("tiles/"+id+"/media",{form}));
  if(res&&res.tile){
    if(res.tile.media)await preload(res.tile.media.thumb||res.tile.media.full);
    putTile(res.tile);
    setStatus(isVid?"Vidéo ajoutée : la case affiche une image extraite de la vidéo.":"Image ajoutée.");
  }else{
    const cur=tiles.find(x=>x.id===id); if(cur&&cur.media&&cur.media.preview===local)cur.media=before||null;
  }
  busy.delete(id); render(); URL.revokeObjectURL(local);
}
let pickFor=null;
$("picker").addEventListener("change",e=>{const f=e.target.files[0];e.target.value="";if(f&&pickFor)attachFile(pickFor,f);});

/* ---------- fiche ---------- */
let openId=null, confirmDel=false;
function openSheet(id){openId=id;confirmDel=false;fillSheet(id,false);if(!$("dlg").open)$("dlg").showModal();}
$("close").onclick=()=>$("dlg").close();
$("dlg").addEventListener("close",()=>{openId=null;});
$("dlg").addEventListener("click",e=>{if(e.target===$("dlg"))$("dlg").close();});

function fillSheet(id,refresh){
  const t=tiles.find(x=>x.id===id); if(!t){$("dlg").close();return;}
  const r=reviews[id]||{};
  // pendant une saisie, ne pas écraser les champs en cours
  const ae=root.activeElement;
  if(refresh&&ae&&$("sheet").contains(ae)&&(ae.tagName==="TEXTAREA"||/^(text|url|date)$/.test(ae.type||"")))return;
  const has=!!fullUrl(t.media);
  const prev=has?`<img alt="" src="${esc(fullUrl(t.media))}">`:t.kind==="client"?`<div class="ph"><span class="kicker">${esc(clientLabel())}</span><span class="subj">${esc(t.subject)}</span></div>`:`<div class="ph"><span class="subj">${esc(t.subject)}</span><span>Pas encore de visuel</span></div>`;
  const others=todoList().filter(x=>x.id!==id);
  $("sheet").innerHTML=`
  <div class="col">
    <div class="preview ${!has&&t.kind==="client"?"client":""}" id="drop">${prev}</div>
    ${canArrange?`<div class="row"><button class="btn ghost" id="pick" type="button">${has?"Remplacer":"Ajouter un visuel"}</button>${has&&canManage?'<button class="btn danger" id="rm" type="button">Retirer</button>':""}</div>
    <p class="meta" style="margin:0">${t.media&&t.media.type==="video"?"Vidéo : la case affiche une image extraite.":"Tu peux aussi glisser un fichier sur l'aperçu."}</p>`:""}
  </div>
  <div class="col">
    <div>
      <p class="eyebrow" style="margin:0 0 4px">${esc(longLabel(t.date))}</p>
      <h2 id="dlgTitle">${esc(t.subject)}</h2>
    </div>
    ${canManage?`
    <div class="row">
      <div class="field" style="flex:0 0 160px"><label for="fdate">Date</label><input id="fdate" type="date" value="${esc(t.date)}"></div>
      <div class="field" style="flex:1 1 200px"><label for="fsubj">Sujet</label><input id="fsubj" type="text" value="${esc(t.subject)}"></div>
    </div>
    <div class="row">
      <label class="check"><input type="checkbox" id="fclient" ${t.kind==="client"?"checked":""}> ${esc(clientLabel())}</label>
    </div>
    <div class="field">
      <span class="lab">Format</span>
      <div class="status-pick" role="radiogroup" aria-label="Format">
        ${[["carousel","Carrousel"],["single","Image unique"],["reel","Reel"]].map(([v,l])=>`<label><input type="radio" name="fformat" value="${v}" ${formatOf(t)===v?"checked":""}> ${l}</label>`).join("")}
      </div>
    </div>`:(formatOf(t)?`<p class="meta" style="margin:0">Format : ${{carousel:"Carrousel",single:"Image unique",reel:"Reel"}[formatOf(t)]}</p>`:"")}
    ${formatOf(t)==="single"?"":`<div class="field">
      <span class="lab">${linkInfo(t).lab}</span>
      ${t.folder?`<a class="foldercard" href="${esc(t.folder)}" target="_blank" rel="noopener">${linkInfo(t).big}<span>${linkInfo(t).label}</span></a>`:(canManage?"":'<span class="meta">Aucun lien ajouté.</span>')}
      ${canManage?`<input id="ffolder" type="url" placeholder="${linkInfo(t).ph}" value="${esc(t.folder||"")}" aria-label="${linkInfo(t).lab}">`:""}
    </div>`}
    ${t.kind==="client"?`<p class="meta" style="margin:0">Contenu « ${esc(clientLabel().toLowerCase())} » : pas de validation nécessaire.</p>`:`<div class="box">
      <h3>Validation</h3>
      <div class="status-pick">
        <label class="ok"><input type="checkbox" id="rok" ${r.validated?"checked":""}> ✓ Validé</label>
        <label class="fix"><input type="checkbox" id="rfix" ${r.changes&&!r.validated?"checked":""}> ✎ Modifications</label>
      </div>
      <div class="field"><label for="rnote">Remarque</label><textarea id="rnote" placeholder="Ce qui est à modifier, une question…">${esc(r.remark||"")}</textarea></div>
      <div class="row"><button class="btn" id="rsave" type="button">Enregistrer</button><span class="meta" id="rmeta">${r.at?"Mis à jour"+(r.byName?" par "+esc(r.byName):"")+" le "+when(r.at):""}</span></div>
      ${others.length?`<button class="btn ghost next" id="rnext" type="button">Publication suivante à valider →</button>`:""}
    </div>`}
    ${canManage?`<div class="confirm" id="delzone">${confirmDel?'Supprimer cette case et son visuel ? <button class="btn danger" id="delyes" type="button">Oui, supprimer</button><button class="btn ghost" id="delno" type="button">Annuler</button>':'<button class="btn danger" id="del" type="button">Supprimer la case</button>'}</div>`:""}
  </div>`;
  wireSheet(t);
}
function patchTile(id,patch){
  const t=tiles.find(x=>x.id===id); if(t)Object.assign(t,patch); render();
  return write(()=>api("tiles/"+id,{body:patch})).then(res=>{if(res&&res.tile){putTile(res.tile);render();}return res;});
}
async function saveReview(id,quiet){
  const btn=$("rsave"); if(btn)btn.disabled=true;
  const body={validated:$("rok").checked,changes:$("rfix").checked,remark:$("rnote").value.trim()};
  reviews[id]={...(reviews[id]||{}),...body}; render();
  const res=await write(()=>api("tiles/"+id+"/review",{body}));
  if(res&&res.review){reviews[id]=res.review; render(); const m=$("rmeta"); if(m&&openId===id){m.textContent="Enregistré ✓";m.className="meta saved";}}
  if($("rsave"))$("rsave").disabled=false;
  return res;
}
function wireSheet(t){
  const id=t.id, on=(i,ev,fn)=>{const el=$(i);if(el)el.addEventListener(ev,fn);};
  on("pick","click",()=>{pickFor=id;$("picker").click();});
  on("rm","click",()=>patchTile(id,{media:null}));
  const drop=$("drop");
  if(canArrange&&drop){drop.addEventListener("dragover",e=>{if(hasFiles(e)){e.preventDefault();drop.style.outline="3px dashed var(--accent)";}});
    drop.addEventListener("dragleave",()=>drop.style.outline="");
    drop.addEventListener("drop",e=>{e.preventDefault();drop.style.outline="";const f=e.dataTransfer.files[0];if(f)attachFile(id,f);});}
  on("fdate","change",e=>{if(e.target.value)patchTile(id,{date:e.target.value});});
  on("fsubj","change",e=>{const v=e.target.value.trim();if(v&&v!==t.subject)patchTile(id,{subject:v});});
  on("fclient","change",e=>patchTile(id,{kind:e.target.checked?"client":"feed"}));
  root.querySelectorAll('input[name="fformat"]').forEach(r=>r.addEventListener("change",e=>{if(e.target.checked)patchTile(id,{format:e.target.value});}));
  on("ffolder","change",e=>{const v=e.target.value.trim();if(v&&!/^https?:\/\//i.test(v)){setStatus("Colle un lien complet qui commence par https://",true);return;}patchTile(id,{folder:v||null});});
  // « Validé » s'enregistre en un clic ; « Modifications » ouvre la remarque.
  on("rok","change",e=>{if(e.target.checked&&$("rfix"))$("rfix").checked=false;saveReview(id,true);});
  on("rfix","change",e=>{if(e.target.checked&&$("rok"))$("rok").checked=false;if(e.target.checked&&$("rnote"))$("rnote").focus();});
  on("rsave","click",()=>saveReview(id,false));
  on("rnext","click",()=>{const n=todoList().find(x=>x.id!==id);if(n)openSheet(n.id);});
  on("del","click",()=>{confirmDel=true;fillSheet(id,false);});
  on("delno","click",()=>{confirmDel=false;fillSheet(id,false);});
  on("delyes","click",async()=>{
    $("dlg").close();
    const keep=tiles; tiles=tiles.filter(x=>x.id!==id); delete reviews[id]; render();
    const res=await write(()=>api("tiles/"+id+"/delete"));
    if(!res){tiles=keep;render();}
  });
}

/* ---------- réglages ---------- */
function applySettings(){
  const c=settings.color||"#2f5d62", r=settings.ratio||"3/4";
  host.style.setProperty("--client",c);
  host.style.setProperty("--ratio",r);
  $("ccolor").value=c; $("r34").setAttribute("aria-pressed",String(r==="3/4")); $("r11").setAttribute("aria-pressed",String(r==="1/1"));
  $$(".clabel").forEach(x=>x.textContent=clientLabel());
}
function saveSetting(patch){
  settings={...settings,...patch}; applySettings();
  write(()=>api("feeds/"+BOOT.feedId+"/settings",{body:patch})).then(res=>{if(res&&res.settings){settings=res.settings;applySettings();}});
}
$("r34").onclick=()=>{saveSetting({ratio:"3/4"});};
$("r11").onclick=()=>{saveSetting({ratio:"1/1"});};
let colorTimer=null;
$("ccolor").addEventListener("input",e=>{host.style.setProperty("--client",e.target.value);clearTimeout(colorTimer);colorTimer=setTimeout(()=>saveSetting({color:e.target.value}),600);});

/* ---------- suppression d'un mois ---------- */
function delInfo(){
  const m=$("delmonthSel").value, list=tiles.filter(t=>monthOf(t)===m), withMedia=list.filter(t=>t.media).length;
  $("delmonthInfo").textContent=list.length+" case"+(list.length>1?"s":"")+(withMedia?", dont "+withMedia+" avec visuel":"")+" seront supprimées, avec leurs validations.";
}
$("delmonthBtn").onclick=()=>{
  const ms=months(); if(!ms.length){setStatus("Aucun mois à supprimer.");return;}
  $("delmonthSel").innerHTML=[...ms].reverse().map(m=>`<option value="${m}">${esc(monthName(m))}</option>`).join("");
  delInfo(); $("delmonthPanel").hidden=false; $("delmonthSel").focus();
};
$("delmonthSel").onchange=delInfo;
$("delmonthNo").onclick=()=>{$("delmonthPanel").hidden=true;};
$("delmonthYes").onclick=async()=>{
  const m=$("delmonthSel").value, btn=$("delmonthYes"); btn.disabled=true;
  setStatus("Suppression de "+monthName(m).toLowerCase()+"…");
  const res=await write(()=>api("feeds/"+BOOT.feedId+"/delete-month",{body:{month:m}}));
  btn.disabled=false;
  if(res){
    tiles=tiles.filter(t=>monthOf(t)!==m); settings={...settings,months:(settings.months||[]).filter(x=>x!==m)};
    $("delmonthPanel").hidden=true; render(); setStatus(monthName(m)+" supprimé.");
  }
};

$("add").onclick=async()=>{
  const btn=$("add"); btn.disabled=true;
  const first=inMonth(month)[0], [yy,mo]=month.split("-").map(Number);
  const d=first?dateOf(first.date):new Date(yy,mo-1,1);
  if(first&&d.getMonth()===mo-1&&d.getDate()<new Date(yy,mo,0).getDate())d.setDate(d.getDate()+1);
  const iso=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
  const res=await write(()=>api("feeds/"+BOOT.feedId+"/tiles",{body:{pos:first?first.pos-1:0,date:iso,subject:"Nouvelle publication",kind:"feed"}}));
  btn.disabled=false;
  if(res&&res.tile){putTile(res.tile);render();openSheet(res.tile.id);}
};

/* ---------- démarrage ---------- */
if(Array.isArray(reviews))reviews={};
$("ownerbar").hidden=!canManage;
const vh=$("viewerhint");
const touch=matchMedia("(hover: none) and (pointer: coarse)").matches;
if(!canManage){vh.hidden=false;vh.textContent=touch?"Touche une publication pour la valider ou laisser une remarque.":canArrange?"Clique sur une publication pour la valider ou laisser une remarque. Tu peux aussi glisser un visuel sur une case, ou faire glisser une case pour changer l'ordre.":"Clique sur une publication pour la valider ou laisser une remarque.";}
renderAppbar(); applySettings(); render();
})();
