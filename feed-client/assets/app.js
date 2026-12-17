/* Espace client M.AD : onglets questionnaire, stratégie, calendrier, feed à valider, stories et statistiques,
   branchés sur l'API WordPress de l'extension. Seul l'onglet affiché est dessiné. */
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
const ID = BOOT.feedId;

/* ---------- outils ---------- */
const MONTHS=["janv.","févr.","mars","avr.","mai","juin","juil.","août","sept.","oct.","nov.","déc."];
const MONTHS_FULL=["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"];
const WD=["dim.","lun.","mar.","mer.","jeu.","ven.","sam."];
const DAYS=["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"];
const $=id=>root.getElementById(id);
const $$=sel=>root.querySelectorAll(sel);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad=n=>String(n).padStart(2,"0");
const isoOf=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
const dateOf=s=>{const [y,m,d]=String(s||"").split("-").map(Number);return y?new Date(y,m-1,d):null;};
const label=s=>{const d=dateOf(s);return d?WD[d.getDay()]+" "+d.getDate()+" "+MONTHS[d.getMonth()]:"Sans date";};
const longLabel=s=>{const d=dateOf(s);return d?DAYS[d.getDay()]+" "+d.getDate()+" "+MONTHS_FULL[d.getMonth()]:"Sans date";};
const when=t=>new Date(t).toLocaleString("fr-FR",{day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"});
const dayLong=t=>new Date(t).toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric"});
const monthName=m=>{const [y,mm]=String(m).split("-").map(Number);const n=MONTHS_FULL[mm-1]||"";return n?n[0].toUpperCase()+n.slice(1)+" "+y:m;};
const monthKey=d=>d.getFullYear()+"-"+pad(d.getMonth()+1);
const addMonths=(m,k)=>{const [y,mm]=m.split("-").map(Number);return monthKey(new Date(y,mm-1+k,1));};
const sizeOf=b=>b>=1048576?(b/1048576).toLocaleString("fr-FR",{maximumFractionDigits:1})+" Mo":Math.max(1,Math.round(b/1024))+" Ko";
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const fullUrl=m=>m?(m.preview||m.full||null):null;
const thumbUrl=m=>m?(m.preview||m.thumb||m.full||null):null;
const obj=v=>v&&!Array.isArray(v)&&typeof v==="object"?v:{};
const reduceMotion=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
const SVG={
  reel:'<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-label="Reel"><path d="M8 5.5v13l11-6.5z"/></svg>',
  carousel:'<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-label="Carrousel"><path d="M7 3h11a3 3 0 0 1 3 3v11h-2V6a1 1 0 0 0-1-1H7z"/><rect x="3" y="7" width="14" height="14" rx="2.5"/></svg>',
  folder:'<svg class="ico folder-ico" viewBox="0 0 30 26" aria-hidden="true"><path d="M2 5a3 3 0 0 1 3-3h7l3 3h10a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="var(--folder)"/><path d="M2 9h26v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#f4cd6b"/></svg>',
  folderBig:'<svg viewBox="0 0 30 26" aria-hidden="true"><path d="M2 5a3 3 0 0 1 3-3h7l3 3h10a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="var(--folder)"/><path d="M2 9h26v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#f4cd6b"/></svg>'
};
SVG.clock='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>';
SVG.bubble='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>';
const GLYPH={
  carousel:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 3h11a3 3 0 0 1 3 3v11h-2V6a1 1 0 0 0-1-1H7z"/><rect x="3" y="7" width="14" height="14" rx="2.5"/></svg>',
  reel:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>'
};
const FMT={carousel:"Carrousel",single:"Post simple",reel:"Reel"};

/* ---------- état ---------- */
const canManage=!!BOOT.user.manage, canArrange=!!BOOT.user.arrange;
const S=BOOT.state;
const TABS=(S.space&&S.space.tabs)||["feed"];
let tiles=S.tiles||[], reviews=obj(S.reviews), comments=obj(S.comments), settings=S.settings||{};
let quiz=S.questionnaire||null, docs=S.docs||[], stats=obj(S.stats);
let version=S.version||0;
const now=new Date(), thisMonth=monthKey(now), todayIso=isoOf(now);
const MKEY="fc-month-"+ID;
let month=store.get(MKEY)||thisMonth;
const clientLabel=()=>settings.clientLabel||"Géré côté client";
const monthOf=t=>String(t.date||"").slice(0,7);
// Une story (kind "story") est la séquence d'écrans d'une journée : elle a son onglet et n'entre pas dans la grille du feed.
const storiesOn=TABS.includes("stories");
const isStory=t=>t.kind==="story";
const posts=()=>tiles.filter(t=>!isStory(t));
const stories=()=>storiesOn?tiles.filter(isStory).sort((a,b)=>String(a.date).localeCompare(String(b.date))||a.pos-b.pos||Number(a.id)-Number(b.id)):[];
const feed=()=>posts().sort((a,b)=>monthOf(b).localeCompare(monthOf(a))||a.pos-b.pos);
const inMonth=m=>feed().filter(t=>monthOf(t)===m);
function months(){
  const set=new Set([...(settings.months||[]),...posts().map(monthOf).filter(Boolean)]);
  return [...set].sort();
}
const slidesOf=t=>t.slides||(t.media?[t.media]:[]);
function formatOf(t){if(isStory(t))return null;if(t.format)return t.format;const sl=slidesOf(t);if(sl.length>1)return"carousel";if(sl[0]&&sl[0].type==="video")return"reel";return null;}
function stateOf(t){if(t.kind==="client")return null;const r=reviews[t.id]||{};if(r.validated)return"ok";if(r.changes)return"fix";return fullUrl(t.media)?"todo":null;}
const todoList=()=>posts().filter(t=>stateOf(t)==="todo").sort((a,b)=>String(a.date).localeCompare(String(b.date)));
const storyTodo=()=>stories().filter(t=>stateOf(t)==="todo");
// Le panneau « À valider » réunit les posts et les stories (marquées « Story »), par date.
const todoAll=()=>[...todoList(),...storyTodo()].sort((a,b)=>String(a.date).localeCompare(String(b.date))||(isStory(a)-isStory(b)));
// Le panneau « À modifier » : posts et stories où le client a demandé des modifications, par date.
const fixAll=()=>[...posts(),...stories()].filter(t=>stateOf(t)==="fix").sort((a,b)=>String(a.date).localeCompare(String(b.date))||(isStory(a)-isStory(b)));
// Commentaires : une discussion par post. L'agence et le client y écrivent, chacun signé de son nom.
const ME_ROLE=canManage?"agency":"client", AGENCY=BOOT.agency||"Agence";
const commentsOf=id=>Array.isArray(comments[id])?comments[id]:[];
const roleName=r=>r==="agency"?AGENCY:"Client";
// Metricool : réservé à l'agence. BOOT.mc vaut null pour un client, et ses posts n'ont pas de « sched ».
const MC=canManage&&BOOT.mc&&BOOT.mc.on?BOOT.mc:null;
// Metricool pas encore connecté : lien vers les réglages, pour que l'agence sache où est passé le bouton.
const MC_SETUP=canManage&&BOOT.mc&&!BOOT.mc.on?(BOOT.mc.setup||BOOT.admin||""):null;
const mcReady=()=>!!(MC&&MC.blog);
const hm=v=>{const [h,m]=String(v||"").split(":");return h?Number(h)+"\u00a0h"+(m&&m!=="00"?"\u00a0"+m:""):"";}; // « 18 h 30 », sans coupure
const mcLive=t=>!!(t.sched&&!t.sched.past);
// À reprogrammer : changé depuis la programmation, ou plus validé par le client.
const mcStale=t=>mcLive(t)&&(t.sched.changed.length>0||stateOf(t)!=="ok");
// Prêt à programmer : validé, avec ses visuels, pas encore programmé, date pas encore passée.
const mcCan=t=>t.kind!=="client"&&stateOf(t)==="ok"&&slidesOf(t).length>0&&!t.sched&&String(t.date)>=todayIso;

/* ---------- échanges avec WordPress ---------- */
function apiUrl(path,query){
  let u=BOOT.rest+path;
  if(query)u+=(u.includes("?")?"&":"?")+new URLSearchParams(query);
  return u;
}
async function api(path,{method="POST",body,form,query,keepalive}={}){
  const opt={method,credentials:"same-origin",headers:{"X-WP-Nonce":BOOT.nonce,"Accept":"application/json"}};
  if(keepalive)opt.keepalive=true;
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
  if(c==="rest_cookie_invalid_nonce"||c==="rest_not_logged_in"||(e&&e.status===401)){expired=true;return"Votre session a expiré : rechargez la page pour continuer.";}
  if(c==="network")return"Connexion perdue. Vérifiez votre connexion internet puis réessayez.";
  if(c==="too_large"||(e&&e.status===413))return"Fichier trop lourd pour l'hébergement.";
  if(c==="fc_forbidden")return(e.message||"Votre accès ne permet pas cette action.");
  if(e&&e.message&&/^fc_/.test(c||""))return e.message;
  return"L'enregistrement a échoué. Réessayez dans un instant.";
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
// Pendant une saisie, on ne redessine pas l'onglet : il le sera dès que le champ est quitté.
const typing=()=>{const ae=root.activeElement;return !!ae&&(ae.tagName==="TEXTAREA"||(ae.tagName==="INPUT"&&/^(text|url|date|month|number|search|time)$/.test(ae.type)));};
let deferred=false;
// Mise à jour discrète : toutes les 10 s, seulement si la page est visible et si quelque chose a changé.
let refreshing=false;
async function refresh(){
  if(refreshing||pending||expired||dragId)return;
  refreshing=true;
  try{
    const d=await api("feeds/"+ID,{method:"GET",query:{since:version}});
    if(d&&d.changed&&!pending&&!dragId){
      version=d.version; tiles=d.tiles||[]; reviews=obj(d.reviews); comments=obj(d.comments); settings=d.settings||{};
      if(d.questionnaire)quiz=d.questionnaire;
      docs=d.docs||[]; stats=obj(d.stats);
      applySettings(); rerender(true);
    }
  }catch(e){ if(e&&(e.status===401||e.status===403||e.code==="rest_cookie_invalid_nonce"))setStatus(errMsg({code:"rest_cookie_invalid_nonce"}),true); }
  finally{refreshing=false;}
}
setInterval(()=>{if(document.hidden)return; if(deferred&&!typing()){deferred=false;renderView();} refresh();},10000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();else flushQuiz(false,true);});
window.addEventListener("focus",()=>refresh());
window.addEventListener("pagehide",()=>flushQuiz(false,true));

let statusTimer=null;
function setStatus(msg,err){
  const s=$("status"); clearTimeout(statusTimer);
  s.className="status"+(err?" err":""); s.textContent=msg||"";
  if(msg&&!err)statusTimer=setTimeout(()=>{s.textContent="";},5000);
}
$("status").addEventListener("click",()=>setStatus(""));

/* ---------- barre du haut et onglets ---------- */
function renderTop(){
  const R=[];
  if(BOOT.feeds.length>1)R.push(`<select id="feedSel" aria-label="Changer d'espace">${BOOT.feeds.map(f=>`<option value="${esc(f.url)}" ${f.id===ID?"selected":""}>${esc(f.name)}</option>`).join("")}</select>`);
  R.push(`<span class="who">${esc(BOOT.user.name)}</span>`);
  if(BOOT.admin)R.push(`<a href="${esc(BOOT.admin)}">Réglages</a>`);
  R.push(`<a href="${esc(BOOT.logout)}">Se déconnecter</a>`);
  $("topnav").innerHTML=R.join("");
  const fs=$("feedSel"); if(fs)fs.onchange=()=>{location.href=fs.value+location.hash;};
  if(canManage&&S.space)$("heroSide").innerHTML=`<span class="pill">${esc((BOOT.types||{})[S.space.type]||"")}</span>`;
}
const VIEWS={feed:()=>renderFeed(),stories:()=>renderStories(),calendrier:()=>renderCal(),questionnaire:()=>renderQuiz(),strategie:f=>renderStrat(f),stats:()=>renderStats()};
let current=null;
// L'onglet Stories reste caché au client tant qu'aucune story n'a été ajoutée.
const tabOn=t=>{if(!TABS.includes(t))return false;const b=$("tab-"+t);return !(b&&b.hidden);};
function show(v,push){
  if(!tabOn(v))v=TABS.find(tabOn)||TABS[0];
  current=v;
  TABS.forEach(t=>{const s=$("v-"+t),b=$("tab-"+t);if(s)s.hidden=t!==v;if(b){b.setAttribute("aria-selected",String(t===v));b.tabIndex=t===v?0:-1;}});
  $("timeline").classList.toggle("on",v==="feed");
  const tb=$("tab-"+v), bar=$("vtabs");
  if(tb&&bar&&bar.scrollWidth>bar.clientWidth)bar.scrollLeft=Math.max(0,tb.offsetLeft-(bar.clientWidth-tb.offsetWidth)/2);
  if(push&&location.hash!=="#"+v)history.pushState(null,"","#"+v);
  deferred=false; renderView();
}
function renderView(force){ if(current&&VIEWS[current])VIEWS[current](force); }
// Après un changement : pastilles des onglets, onglet affiché et fiche ouverte.
function rerender(fromRefresh){
  badges();
  if(fromRefresh&&typing()&&current!=="feed")deferred=true; else renderView();
  if($("dlg").open&&openId)fillSheet(openId,true);
}
function badges(){
  const set=(t,txt,dot,title)=>{const b=root.querySelector("#tab-"+t+" .b");if(!b)return;b.hidden=!txt&&!dot;b.textContent=dot?"":txt;b.classList.toggle("dot",!!dot);if(title)b.title=title;else b.removeAttribute("title");};
  const n=todoAll().length, ns=storyTodo().length;
  set("feed",n?String(n):"",false,n?n+" à valider"+(ns?" dont "+ns+" stor"+(ns>1?"ies":"y"):""):"");
  set("questionnaire","",!canManage&&quiz&&quiz.status!=="submitted","À remplir");
  const sn=storyTodo().length;
  set("stories",sn?String(sn):"",false,sn?sn+" à valider":"");
  const sb=$("tab-stories");
  if(sb){const off=!canManage&&!stories().length;if(sb.hidden!==off){sb.hidden=off;if(off&&current==="stories")show(TABS.find(tabOn));}}
}
$$(".vtab").forEach(b=>{
  b.addEventListener("click",()=>show(b.dataset.v,true));
  b.addEventListener("keydown",e=>{
    if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;
    const vis=TABS.filter(tabOn), i=vis.indexOf(b.dataset.v), n=vis[(i+(e.key==="ArrowRight"?1:-1)+vis.length)%vis.length];
    show(n,true); $("tab-"+n).focus();
  });
});
window.addEventListener("popstate",()=>{const h=location.hash.slice(1);if(tabOn(h)&&h!==current)show(h);});
function initialTab(){
  const h=location.hash.slice(1);
  if(tabOn(h))return h;
  if(!canManage&&TABS.includes("questionnaire")&&quiz&&quiz.status!=="submitted")return"questionnaire";
  if(TABS.includes("feed"))return"feed";
  return TABS[0];
}

/* ---------- feed : mois ---------- */
function renderMonths(){
  const el=$("months"); if(!el)return;
  const ms=months(); if(!ms.includes(month)&&ms.length)month=ms[ms.length-1];
  el.innerHTML=ms.map(m=>`<button class="mtab" type="button" data-m="${m}" aria-pressed="${m===month}">${esc(monthName(m))}</button>`).join("")
    +(canManage?'<button class="mtab add" id="addmonth" type="button">+ Ajouter un mois</button>':"");
  el.querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{month=b.dataset.m;store.set(MKEY,month);renderMonths();jumpTo(month);});
  $("timeline").innerHTML=[...ms].reverse().map(m=>{
    const todo=posts().filter(t=>monthOf(t)===m&&stateOf(t)==="todo").length;
    return `<button class="tl-item" type="button" data-m="${m}" aria-current="${m===spyMonth}"><span>${esc(monthName(m))}${todo?`<small>${todo} à valider</small>`:""}</span><span class="dot"></span>${todo?'<span class="td" aria-hidden="true"></span>':""}</button>`;
  }).join("");
  $("timeline").querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{month=b.dataset.m;store.set(MKEY,month);spyMonth=month;markTimeline();jumpTo(month);});
  const am=$("addmonth"); if(am)am.onclick=()=>{
    const last=ms[ms.length-1]||month; const nm=ms.length?addMonths(last,1):last; month=nm; store.set(MKEY,month);
    saveSetting({months:[...new Set([...(settings.months||[]),nm])].sort()}); renderFeed();
    setStatus(monthName(nm)+" ajouté. Clique sur « Ajouter un post » pour créer ses publications.");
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
  spyTick=false; if(current!=="feed"||(io&&seen.size))return;
  const firsts=[...$$(".tile .mchip")].map(c=>c.closest(".tile"));
  if(!firsts.length)return;
  let cur=firsts[0].dataset.month;
  firsts.forEach(el=>{if(el.getBoundingClientRect().top<=window.innerHeight*0.35)cur=el.dataset.month;});
  if(cur!==spyMonth){spyMonth=cur;markTimeline();}
}
window.addEventListener("scroll",()=>{if(!spyTick){spyTick=true;requestAnimationFrame(spy);}},{passive:true});
function jumpTo(m){
  const el=root.querySelector('.tile[data-month="'+m+'"]');
  if(!el){setStatus("Aucun post en "+monthName(m).toLowerCase()+" pour l'instant."+(canManage?" Clique sur « Ajouter un post ».":""));return;}
  el.scrollIntoView({behavior:reduceMotion()?"auto":"smooth",block:"start"});
  root.querySelectorAll('.tile[data-month="'+m+'"]').forEach(x=>{x.classList.remove("flash");void x.offsetWidth;x.classList.add("flash");});
}
// Envois en cours, par post : [{key,name,kind,p,preview,replace}]
const ups=new Map();
const upsOf=id=>ups.get(id)||[];
function upLabel(id){const a=upsOf(id);if(!a.length)return"";const c=a[0];return"Envoi"+(a.length>1?" de "+a.length+" fichiers":"")+(c.p>0&&c.p<1?" · "+Math.round(c.p*100)+" %":"…");}

/* ---------- feed : grille ---------- */
function imgTag(m,i,cls){
  if(m.preview)return `<img alt=""${cls?` class="${cls}"`:""} src="${esc(m.preview)}">`;
  const srcset=m.thumb&&m.thumb!==m.full?` srcset="${esc(m.thumb)} ${m.tw||640}w, ${esc(m.full)} ${m.w||1440}w" sizes="(max-width: 967px) 33vw, 311px"`:"";
  return `<img alt="" src="${esc(m.thumb||m.full)}"${srcset} loading="${i<9?"eager":"lazy"}" decoding="async">`;
}
// Une ligne des panneaux « À valider » et « À modifier ». « note » : dernier message du client, en italique.
function todoItem(t,note){
  const sto=isStory(t), n=slidesOf(t).length;
  const sub=sto?n+" écran"+(n>1?"s":""):FMT[formatOf(t)]||"";
  const img=thumbUrl(t.media);
  return `<li><button class="todo-item${sto?" story":""}" type="button" data-id="${t.id}">${img?`<img alt="" src="${esc(img)}" loading="lazy" decoding="async">`:'<span class="noimg"></span>'}<span class="tx">${sto?'<span class="ttag">Story</span>':""}<b>${esc(t.subject)}</b><span>${esc(longLabel(t.date))}${sub?" · "+sub:""}</span>${note?`<q class="fnote">${esc(note)}</q>`:""}</span></button></li>`;
}
// Ce que le client a écrit en dernier sur ce post : c'est en général sa demande de modification.
function lastClientNote(t){
  const c=commentsOf(t.id).filter(x=>x.role==="client"&&!x.pending).pop();
  return c?String(c.body||"").replace(/\s+/g," ").trim():"";
}
function wireTodo(list){
  list.querySelectorAll(".todo-item").forEach(b=>b.onclick=()=>{const t=tiles.find(x=>x.id===b.dataset.id);if(t&&isStory(t))openStoryCard(t.id);else openSheet(b.dataset.id);});
}
function renderTodo(){
  const list=todoAll();
  $("todoCount").textContent=list.length;
  $("todoList").innerHTML=list.length?list.map(t=>todoItem(t)).join("")
    :'<li class="todo-empty">Rien à valider pour l\'instant.</li>';
  wireTodo($("todoList"));
  // « À modifier » n'apparaît que s'il y a des demandes de modification en cours.
  const fix=fixAll(), fp=$("fixPanel");
  if(!fp)return;
  fp.hidden=!fix.length;
  $("fixCount").textContent=fix.length;
  $("fixList").innerHTML=fix.map(t=>todoItem(t,lastClientNote(t))).join("");
  wireTodo($("fixList"));
}
function counts(){
  const all=[...posts(),...stories()], n=s=>all.filter(t=>stateOf(t)===s).length;
  $("counts").innerHTML=`<li><b>${n("todo")}</b><span>à valider</span></li><li><b>${n("fix")}</b><span>à modifier</span></li><li><b>${n("ok")}</b><span>validés</span></li>`;
}
function linkInfo(t){
  if(isStory(t))return{label:"Ouvrir le dossier",lab:"Dossier de la story",ph:"Colle le lien du dossier Drive",small:SVG.folder,big:SVG.folderBig};
  const f=formatOf(t);
  if(f==="carousel")return{label:"Voir le carrousel",lab:"Lien du carrousel",ph:"Colle le lien du carrousel (dossier Drive)",small:`<span class="linkchip">${GLYPH.carousel}</span>`,big:`<span class="linkchip big">${GLYPH.carousel}</span>`};
  if(f==="reel")return{label:"Voir la vidéo",lab:"Lien de la vidéo",ph:"Colle le lien de la vidéo",small:`<span class="linkchip">${GLYPH.reel}</span>`,big:`<span class="linkchip big">${GLYPH.reel}</span>`};
  return{label:"Ouvrir le dossier",lab:"Dossier du contenu",ph:"Colle le lien du dossier Drive",small:SVG.folder,big:SVG.folderBig};
}
function tileInner(t,i){
  const r=reviews[t.id]||{}, has=!!fullUrl(t.media), up=upsOf(t.id), upPrev=!has&&up.find(u=>u.preview);
  let body;
  if(has) body=imgTag(t.media,i);
  else if(upPrev) body=imgTag({preview:upPrev.preview},i);
  else if(t.kind==="client") body=`<div class="ph"><span class="kicker">${esc(clientLabel())}</span><span class="subj">${esc(t.subject)}</span></div>`;
  else body=`<div class="ph"><span class="subj">${esc(t.subject)}</span>${canArrange?"<span>Déposez une ou plusieurs images, ou une vidéo</span>":"<span>Visuel à venir</span>"}</div>`;
  const li=linkInfo(t);
  const left=(has&&t.kind==="client"?`<span class="ctag">${esc(clientLabel())}</span>`:"")+(t.folder?`<a class="folder-link" href="${esc(t.folder)}" target="_blank" rel="noopener" title="${li.label}" aria-label="${li.label}">${li.small}</a>`:"");
  const st=stateOf(t);
  const big=st==="ok"?'<span class="stamp ok"><i>✓</i>Validé</span>':st==="fix"?'<span class="stamp fix"><i>✎</i>À modifier</span>':st==="todo"?'<span class="stamp todo"><i></i>À valider</span>':"";
  const right=mcTag(t)+noteTag(t)+(formatOf(t)==="reel"?SVG.reel:formatOf(t)==="carousel"?SVG.carousel:"");
  return body+big+`<div class="marks"><span class="l">${left}</span><span class="r">${right}</span></div><span class="date"><b>${esc(label(t.date))}</b><small>${esc(t.subject)}</small></span>`+(up.length?`<div class="busy"><span class="spin"></span><span data-upt="${t.id}">${upLabel(t.id)}</span></div>`:"");
}
// Programmé dans Metricool (agence) ; en orange s'il faut reprogrammer.
function mcTag(t){
  if(!mcLive(t))return"";
  const s=t.sched, bad=mcStale(t);
  return `<span class="tag-mc${bad?" bad":""}" title="${bad?"À reprogrammer dans Metricool":(s.draft?"Brouillon Metricool":"Programmé dans Metricool")+" : "+esc(label(s.date))+" à "+esc(hm(s.time))}">${SVG.clock}${esc(s.time)}</span>`;
}
// Nombre de commentaires ; en rose quand le dernier vient de l'autre côté (une réponse est attendue).
function noteTag(t){
  const cl=commentsOf(t.id); if(!cl.length)return"";
  const last=cl[cl.length-1], theirs=last.role!==ME_ROLE;
  return `<span class="tag-note${theirs?" theirs":""}" title="${cl.length} commentaire${cl.length>1?"s":""}, le dernier de ${esc(last.by||roleName(last.role))}">${SVG.bubble}${cl.length}</span>`;
}
function renderFeed(){
  if(!$("v-feed"))return;
  renderMonths();
  const g=$("grid"), frag=document.createDocumentFragment();
  const list=feed(); let prevM=null;
  list.forEach((t,i)=>{
    const m=monthOf(t), firstOfMonth=m!==prevM; prevM=m;
    const el=document.createElement("div");
    const st=stateOf(t), has=!!fullUrl(t.media);
    el.className="tile"+(has?(t.kind==="client"?" client-img":""):t.kind==="client"?" client":" empty")+(st==="ok"?" done":"");
    el.tabIndex=0; el.setAttribute("role","button"); el.dataset.id=t.id; el.dataset.month=m;
    const nc=commentsOf(t.id).length;
    el.setAttribute("aria-label",longLabel(t.date)+", "+t.subject+({ok:", validé",fix:", à modifier",todo:", à valider"}[st]||"")+(nc?", "+nc+" commentaire"+(nc>1?"s":""):""));
    el.innerHTML=tileInner(t,i)+(firstOfMonth?`<span class="mchip">${esc(monthName(m))}</span>`:"");
    el.addEventListener("click",e=>{if(e.target.closest(".folder-link"))return;openSheet(t.id);});
    el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openSheet(t.id);}});
    if(canArrange)wireDnD(el,t);
    frag.appendChild(el);
  });
  g.replaceChildren(frag);
  if(!list.length)g.innerHTML='<p class="hint" style="grid-column:1/-1;padding:30px 0">'+(canManage?"Aucun post pour l'instant : ajoute un post ou importe un fichier Excel pour commencer.":"Aucune publication pour l'instant.")+'</p>';
  counts(); renderTodo(); watchTiles(); requestAnimationFrame(spy);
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
    if(hasFiles(e)){const fs=[...e.dataTransfer.files];if(fs.length)addFiles(t.id,fs);return;}
    if(dragId&&dragId!==t.id)moveTile(dragId,t.id);
  });
}
// Empêche le navigateur d'ouvrir un fichier lâché à côté d'une zone de dépôt
window.addEventListener("dragover",e=>{if(hasFiles(e))e.preventDefault();});
window.addEventListener("drop",e=>{if(hasFiles(e))e.preventDefault();});

const putTile=nt=>{if(!nt)return;const i=tiles.findIndex(x=>x.id===nt.id);if(i<0)tiles.push(nt);else tiles[i]=nt;};
async function moveTile(fromId,toId){
  const a=tiles.find(x=>x.id===fromId), b=tiles.find(x=>x.id===toId);
  if(!a||!b)return;
  if(monthOf(a)!==monthOf(b)){setStatus(canManage?"Pour passer un post à un autre mois, change sa date dans sa fiche ou glisse-le dans le calendrier.":"Un post se déplace à l'intérieur de son mois.",true);return;}
  const v=inMonth(monthOf(a)), from=v.findIndex(x=>x.id===fromId), to=v.findIndex(x=>x.id===toId);
  const rest=v.filter(x=>x.id!==fromId), idx=rest.findIndex(x=>x.id===toId);
  const insertAt=from<to?idx+1:idx; // vers le bas : après la cible ; vers le haut : avant
  const prev=rest[insertAt-1], next=rest[insertAt];
  const pos=prev&&next?(prev.pos+next.pos)/2:prev?prev.pos+1:next?next.pos-1:0;
  tiles=tiles.map(x=>x.id===fromId?{...x,pos}:x); rerender();
  const res=await write(()=>api("tiles/"+fromId,{body:{pos}}));
  if(res&&res.tile){putTile(res.tile);}
}
// Place d'un post daté iso dans son mois : avant le premier post plus ancien (le plus récent reste en haut à gauche).
function posFor(iso,skipId){
  const list=inMonth(iso.slice(0,7)).filter(t=>t.id!==skipId);
  let idx=list.findIndex(t=>String(t.date)<iso); if(idx<0)idx=list.length;
  const prev=list[idx-1], next=list[idx];
  return prev&&next?(prev.pos+next.pos)/2:prev?prev.pos+1:next?next.pos-1:0;
}
async function addPost(iso,btn){
  if(btn)btn.disabled=true;
  const res=await write(()=>api("feeds/"+ID+"/tiles",{body:{pos:posFor(iso),date:iso,subject:"Nouveau post",kind:"feed"}}));
  if(btn)btn.disabled=false;
  if(res&&res.tile){
    putTile(res.tile); rerender(); openSheet(res.tile.id);
    const s=$("fsubj"); if(s){s.focus();s.select();}
  }
}

async function addStory(iso,btn){
  if(btn)btn.disabled=true;
  const res=await write(()=>api("feeds/"+ID+"/tiles",{body:{pos:0,date:iso,subject:"Nouvelle story",kind:"story"}}));
  if(btn)btn.disabled=false;
  if(res&&res.tile){
    smonth=monthOf(res.tile); store.set(SMKEY,smonth);
    putTile(res.tile); rerender(); openSheet(res.tile.id);
    const s=$("fsubj"); if(s){s.focus();s.select();}
  }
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
// Image de couverture neutre, quand le navigateur ne sait pas lire la vidéo.
function placeholderPoster(){
  const c=document.createElement("canvas"); c.width=720; c.height=1280;
  const x=c.getContext("2d"); x.fillStyle="#D5DCEF"; x.fillRect(0,0,720,1280);
  x.fillStyle="#141414"; x.beginPath(); x.moveTo(300,560); x.lineTo(300,720); x.lineTo(430,640); x.closePath(); x.fill();
  return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error("conversion")),"image/jpeg",.8));
}
const kindOf=f=>/^video\//.test(f.type)||/\.(mov|mp4|m4v|webm)$/i.test(f.name)?"video":/^image\//.test(f.type)||/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)?"image":null;
// Taille d'un morceau : sous la limite d'envoi de l'hébergement, 8 Mo au plus.
const CHUNK=Math.max(262144,Math.min(8388608,(BOOT.maxUpload||2097152)-131072));
const MAX_VIDEO=BOOT.maxVideo||314572800;
const newToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(36).padStart(2,"0")).join("");
// Nouvel essai après une coupure réseau ou un serveur momentanément indisponible.
async function retry(fn){
  for(let i=0;;i++){
    try{return await fn();}
    catch(e){if(i>=3||!(e&&(e.code==="network"||[502,503,504].includes(e.status))))throw e;await new Promise(r=>setTimeout(r,700*(i+1)*(i+1)));}
  }
}
// Un fichier part en morceaux ; seul le dernier passe par la file des écritures (c'est lui qui crée le visuel).
async function sendFile(id,blob,o){
  const tok=newToken(), total=blob.size;
  for(let off=0;;){
    const end=Math.min(total,off+CHUNK), last=end>=total, at=off;
    const form=()=>{const f=new FormData();f.append("token",tok);f.append("offset",at);f.append("total",total);f.append("type",o.type);f.append("name",o.name);f.append("chunk",blob.slice(at,end),"part");if(last&&o.poster)f.append("poster",o.poster,"couverture.jpg");if(last&&o.replace)f.append("replace",o.replace);return f;};
    if(last)return write(()=>retry(()=>api("tiles/"+id+"/slides",{form:form()})));
    try{await retry(()=>api("tiles/"+id+"/slides",{form:form()}));}catch(e){setStatus(errMsg(e),true);return null;}
    off=end; o.progress(off/total);
  }
}
async function sendItem(id,it){
  let blob, poster=null;
  if(it.kind==="image"){
    try{blob=await imageToJpeg(it.file);}catch(e){setStatus("« "+it.name+" » n'a pas pu être lue. Essayez en JPG ou PNG.",true);return null;}
    it.preview=URL.createObjectURL(blob);
  }else{
    blob=it.file;
    try{poster=await videoFrame(it.file);}
    catch(e){poster=await placeholderPoster().catch(()=>null);it.warn="Ce navigateur ne sait pas lire « "+it.name+" » : exportez-la en MP4 (H.264) pour qu'elle se lise partout.";}
    if(poster)it.preview=URL.createObjectURL(poster);
  }
  rerender();
  return sendFile(id,blob,{type:it.kind,name:it.name,poster,replace:it.replace,progress:p=>{it.p=p;paintUp(id);}});
}
function paintUp(id){
  $$('[data-upt="'+id+'"]').forEach(el=>{el.textContent=upLabel(id);});
  upsOf(id).forEach(u=>{const b=root.querySelector('[data-up="'+u.key+'"] .bar i');if(b)b.style.width=Math.round(u.p*100)+"%";});
}
// Ajoute des images ou des vidéos à un post (plusieurs : carrousel). Avec replace, le fichier remplace ce visuel.
let upChain=Promise.resolve();
function addFiles(id,files,opt={}){
  if(!canArrange){setStatus("Votre accès ne permet pas d'ajouter des visuels.",true);return;}
  const items=[];
  for(const f of files){
    const kind=kindOf(f);
    if(!kind){setStatus("« "+f.name+" » n'est ni une image ni une vidéo.",true);continue;}
    if(kind==="video"&&f.size>MAX_VIDEO){setStatus("« "+f.name+" » dépasse "+sizeOf(MAX_VIDEO)+" : exportez la vidéo en 1080p (MP4) pour l'alléger.",true);continue;}
    items.push({key:newToken(),file:f,name:f.name,kind,p:0,preview:null,replace:opt.replace||null});
    if(opt.replace)break;
  }
  if(!items.length)return;
  ups.set(id,[...upsOf(id),...items]); rerender();
  const run=async()=>{
    let ok=0, vids=0, warn=null;
    for(const it of items){
      const res=await sendItem(id,it).catch(e=>{setStatus(errMsg(e),true);return null;});
      if(res&&res.tile){putTile(res.tile);ok++;if(it.kind==="video")vids++;if(it.warn||res.warning)warn=it.warn||res.warning;}
      const left=upsOf(id).filter(x=>x!==it); if(left.length)ups.set(id,left);else ups.delete(id);
      if(it.preview)URL.revokeObjectURL(it.preview);
      rerender();
    }
    if(ok){
      const t=tiles.find(x=>x.id===id), n=t?slidesOf(t).length:0, st=!!t&&isStory(t);
      let msg=opt.replace?(st?"Écran remplacé.":"Visuel remplacé."):ok===1?(vids?(warn?"Vidéo envoyée.":"Vidéo ajoutée : elle se lit directement dans "+(st?"la story.":"le post.")):"Image ajoutée."):ok+(st?" écrans ajoutés.":" visuels ajoutés.");
      if(!opt.replace&&n>1)msg+=st?" Cette story compte "+n+" écrans.":" Ce post est un carrousel de "+n+" visuels.";
      setStatus(warn?msg+" "+warn:msg,!!warn);
    }
  };
  upChain=upChain.then(run,run);
  return upChain;
}
function removeSlide(id,sid){
  const t=tiles.find(x=>x.id===id); if(!t)return;
  t.slides=slidesOf(t).filter(x=>x.id!==sid); t.media=t.slides[0]||null; rmAsk=null; rerender();
  return write(()=>api("slides/"+sid+"/delete")).then(res=>{if(res&&res.tile){putTile(res.tile);rerender();setStatus("Visuel retiré.");}});
}
function orderSlides(id,ids){
  const t=tiles.find(x=>x.id===id); if(!t)return;
  const by={}; slidesOf(t).forEach(x=>{by[x.id]=x;});
  t.slides=ids.map(i=>by[i]).filter(Boolean); t.media=t.slides[0]||null; rerender();
  return write(()=>api("tiles/"+id+"/slides/order",{body:{ids}})).then(res=>{if(res&&res.tile){putTile(res.tile);rerender();}});
}
let pickFor=null, pickReplace=null;
function pick(id,replace){pickFor=id;pickReplace=replace||null;const p=$("picker");p.multiple=!replace;p.click();}
$("picker").addEventListener("change",e=>{const fs=[...e.target.files];e.target.value="";if(fs.length&&pickFor)addFiles(pickFor,fs,{replace:pickReplace});});

/* ---------- visionneuse : image, carrousel ou vidéo, comme sur Instagram ---------- */
let vIdx=0, rmAsk=null, viewerGo=null;
const viewerKey=t=>{const sl=slidesOf(t);if(sl.length)return t.id+"|"+sl.map(x=>x.id+":"+x.full).join(",");const u=upsOf(t.id).find(x=>x.preview);return t.id+"|"+(u?u.preview:"vide")+"|"+t.kind+"|"+t.subject;};
function viewerHtml(t){
  const sl=slidesOf(t), n=sl.length, key=esc(viewerKey(t)), st=isStory(t);
  if(!n){
    const u=upsOf(t.id).find(x=>x.preview);
    const inner=u?`<img alt="" src="${esc(u.preview)}">`:st?`<div class="ph"><span class="subj">${esc(t.subject)}</span><span>Pas encore d'écran</span></div>`:t.kind==="client"?`<div class="ph"><span class="kicker">${esc(clientLabel())}</span><span class="subj">${esc(t.subject)}</span></div>`:`<div class="ph"><span class="subj">${esc(t.subject)}</span><span>Pas encore de visuel</span></div>`;
    return `<div class="preview ${!u&&t.kind==="client"?"client":""}${st?" story":""}" id="viewer" data-key="${key}">${inner}</div>`;
  }
  const r0=sl[0].w&&sl[0].h?sl[0].w/sl[0].h:.75, r=st?.5625:Math.min(1.91,Math.max(.5625,r0));
  const label=st?"Story de "+n+" écran"+(n>1?"s":""):n>1?"Carrousel de "+n+" visuels":sl[0].type==="video"?"Vidéo":"Visuel";
  return `<div class="viewer${n>1?" multi":""}${st?" story":""}" id="viewer" data-key="${key}" tabindex="0" role="region" aria-roledescription="carrousel" aria-label="${label}" style="--vr:${r.toFixed(4)}">
    <div class="track" id="track">${sl.map((x,i)=>`<div class="slide" role="group" aria-label="${i+1} sur ${n}">${x.type==="video"?`<button class="vplay" type="button" data-i="${i}" aria-label="Lire la vidéo${x.name?" "+esc(x.name):""}"><img alt="" decoding="async" ${i<2?"src":"data-src"}="${esc(x.full)}"><span class="pl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg></span><span class="vlab">Vidéo</span></button>`:`<img alt="" decoding="async" ${i<2?"src":"data-src"}="${esc(x.full)}">`}</div>`).join("")}</div>
    ${n>1?`<button class="vnav prev" id="vprev" type="button" aria-label="Visuel précédent">‹</button><button class="vnav next" id="vnext" type="button" aria-label="Visuel suivant">›</button><span class="vcount" id="vcount" aria-hidden="true">1 / ${n}</span><div class="${st?"vbars":"vdots"}" id="vdots">${sl.map((_,i)=>`<button type="button" data-go="${i}" aria-label="Visuel ${i+1}"></button>`).join("")}</div>`:""}
    <a class="vzoom" id="vzoom" href="${esc(sl[0].type==="video"?sl[0].video:sl[0].full)}" target="_blank" rel="noopener" title="Agrandir" aria-label="Agrandir">⤢</a>
  </div>`;
}
function actsHtml(t){
  const sl=slidesOf(t), n=sl.length; if(!n)return"";
  const i=Math.min(vIdx,n-1), x=sl[i];
  const st=isStory(t);
  return `<span class="meta">${n>1?`${st?"Écran":"Visuel"} <b>${i+1}</b> sur ${n}`:x.type==="video"?"La vidéo":st?"L'écran":"Le visuel"}</span>`+(rmAsk===x.id
    ?`<button class="btn danger sm" type="button" data-act="rmyes">Oui, retirer</button><button class="btn ghost sm" type="button" data-act="rmno">Annuler</button>`
    :`<button class="btn ghost sm" type="button" data-act="rep">Remplacer</button><button class="btn ghost sm" type="button" data-act="rm">Retirer</button>`);
}
function stripHtml(t){
  const sl=slidesOf(t), up=upsOf(t.id), any=sl.length+up.length, cur=Math.min(vIdx,Math.max(0,sl.length-1));
  const help=isStory(t)?(any
    ?(canManage?"Glisse d'autres écrans ici pour les ajouter à la séquence. Fais glisser les miniatures pour changer l'ordre, ou dépose un fichier sur une miniature pour la remplacer."
               :"Glissez d'autres écrans ici pour les ajouter à la séquence. Faites glisser les miniatures pour changer l'ordre, ou déposez un fichier sur une miniature pour la remplacer.")
    :(canManage?"Glisse ici les écrans de la story dans l'ordre (images ou vidéos), ou clique sur +.":"Glissez ici les écrans de la story dans l'ordre (images ou vidéos), ou cliquez sur +."))
    :any
    ?(canManage?"Glisse d'autres images ou vidéos ici pour les ajouter. Fais glisser les miniatures pour changer l'ordre, ou dépose un fichier sur une miniature pour la remplacer."
               :"Glissez d'autres images ou vidéos ici pour les ajouter. Faites glisser les miniatures pour changer l'ordre, ou déposez un fichier sur une miniature pour la remplacer.")
    :(canManage?"Glisse ici une image, plusieurs images (carrousel) ou une vidéo, ou clique sur +.":"Glissez ici une image, plusieurs images (carrousel) ou une vidéo, ou cliquez sur +.");
  return `${sl.length?`<div class="row slideacts" id="slideacts">${actsHtml(t)}</div>`:""}
    <div class="strip" id="strip">${sl.map((x,i)=>`<button class="sthumb${i===cur?" cur":""}" type="button" draggable="true" data-sid="${x.id}" aria-label="Voir le visuel ${i+1}${x.name?" ("+esc(x.name)+")":""}"><img alt="" src="${esc(x.thumb||x.full)}" loading="lazy" decoding="async"><span class="n">${i+1}</span>${x.type==="video"?'<span class="vb" aria-hidden="true">▶</span>':""}</button>`).join("")}${up.map(u=>`<span class="sthumb up" data-up="${u.key}">${u.preview?`<img alt="" src="${esc(u.preview)}">`:""}<span class="bar"><i style="width:${Math.round(u.p*100)}%"></i></span><span class="spin"></span></span>`).join("")}<button class="sadd" id="sadd" type="button" title="Ajouter des images ou des vidéos" aria-label="Ajouter des images ou des vidéos">+</button></div>
    <p class="meta" style="margin:0">${help}</p>`;
}
function wireViewer(t){
  viewerGo=null;
  const v=$("viewer"), tr=$("track"); if(!v||!tr)return;
  const slides=[...tr.children], n=slides.length, sl=slidesOf(t);
  const load=i=>{const im=slides[i]&&slides[i].querySelector("img[data-src]");if(im){im.src=im.dataset.src;im.removeAttribute("data-src");}};
  const show=i=>{
    if(i!==vIdx&&rmAsk)rmAsk=null;
    vIdx=i; for(let k=i-1;k<=i+1;k++)load(k);
    if($("vcount"))$("vcount").textContent=(i+1)+" / "+n;
    $$("#vdots button").forEach((d,k)=>{if(k===i)d.setAttribute("aria-current","true");else d.removeAttribute("aria-current");d.classList.toggle("seen",k<i);});
    if($("vprev"))$("vprev").disabled=i<=0;
    if($("vnext"))$("vnext").disabled=i>=n-1;
    const x=sl[i]; if(x&&$("vzoom"))$("vzoom").href=x.type==="video"?x.video:x.full;
    $$("#strip .sthumb[data-sid]").forEach((b,k)=>b.classList.toggle("cur",k===i));
    const a=$("slideacts"); if(a)a.innerHTML=actsHtml(t);
  };
  const go=i=>{i=Math.max(0,Math.min(n-1,i));tr.scrollTo({left:i*tr.clientWidth,behavior:reduceMotion()?"auto":"smooth"});if(!tr.clientWidth)show(i);};
  viewerGo=go;
  let raf=0;
  tr.addEventListener("scroll",()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{const i=Math.round(tr.scrollLeft/Math.max(1,tr.clientWidth));if(i!==vIdx)show(i);});},{passive:true});
  if($("vprev"))$("vprev").onclick=()=>go(vIdx-1);
  if($("vnext"))$("vnext").onclick=()=>go(vIdx+1);
  $$("#vdots button").forEach(d=>{d.onclick=()=>go(+d.dataset.go);});
  const big=k=>{const cur=tiles.find(x=>x.id===t.id)||t;if(isStory(cur))openStory(cur,k);else openLightbox(cur,k);};
  tr.addEventListener("click",e=>{const s=e.target.closest(".slide"),k=slides.indexOf(s);if(k>=0)big(k);});
  if($("vzoom"))$("vzoom").addEventListener("click",e=>{e.preventDefault();big(vIdx);});
  v.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target===v){e.preventDefault();big(vIdx);}else if(e.key==="ArrowLeft"){e.preventDefault();go(vIdx-1);}else if(e.key==="ArrowRight"){e.preventDefault();go(vIdx+1);}});
  const start=Math.min(vIdx,n-1); show(start);
  if(start)requestAnimationFrame(()=>{tr.scrollLeft=start*tr.clientWidth;});
}
// Remet la visionneuse en place sans la redessiner si ses visuels n'ont pas changé (elle reste sur le même visuel).
function mountViewer(t,keep){
  const slot=$("vslot"); if(!slot)return;
  if(keep){const tr=keep.querySelector(".track"), x=tr?tr.scrollLeft:0;slot.replaceWith(keep);if(tr)tr.scrollLeft=x;return;}
  slot.insertAdjacentHTML("afterend",viewerHtml(t)); slot.remove(); wireViewer(t);
}

/* ---------- fiche d'un post ---------- */
let openId=null, confirmDel=false, cdelAsk=null, mcAsk=false, mcBusy=null;
const drafts={};
function openSheet(id){if(id!==openId){vIdx=0;rmAsk=null;cdelAsk=null;mcAsk=false;}openId=id;confirmDel=false;fillSheet(id,false);if(!$("dlg").open)$("dlg").showModal();}
$("close").onclick=()=>$("dlg").close();
$("dlg").addEventListener("close",()=>{openId=null;if($("vbox").open)$("vbox").close();});

/* ---------- visionneuse en grand : image seule, carrousel ou vidéo ---------- */
// Un clic sur un visuel de la fiche l'ouvre en grand ; on y fait défiler le carrousel (« Slide 2 / 5 »).
// Une vidéo n'est téléchargée que quand sa slide est affichée ici, et s'arrête dès qu'on la quitte.
const PLAY_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>';
let lb=null;
const lbIdle=(x,load)=>`<img alt="" decoding="async" ${load?"src":"data-src"}="${esc(x.full)}">`+(x.type==="video"?`<span class="pl" aria-hidden="true">${PLAY_SVG}</span>`:"");
function lbVideoOn(s,x){
  if(s.querySelector("video"))return;
  s.innerHTML=`<video controls playsinline poster="${esc(x.full)}" src="${esc(x.video)}"${x.w&&x.h?` width="${x.w}" height="${x.h}"`:""}></video><p class="vbox-err" hidden>Ce navigateur ne sait pas lire cette vidéo. <a href="${esc(x.video)}" download>Télécharger la vidéo</a></p>`;
  const v=s.querySelector("video");
  v.addEventListener("error",()=>{v.hidden=true;s.querySelector(".vbox-err").hidden=false;});
  const p=v.play(); if(p&&p.catch)p.catch(()=>{});
}
function lbVideoOff(s,x){
  const v=s.querySelector("video"); if(!v)return;
  v.pause(); v.removeAttribute("src"); v.load(); s.innerHTML=lbIdle(x,true);
}
function openLightbox(t,i){
  const sl=slidesOf(t), n=sl.length; if(!n)return;
  i=Math.max(0,Math.min(n-1,i||0));
  const box=$("vbox"), inn=$("vboxIn");
  if(lb&&lb.stop)lb.stop();
  inn.classList.remove("story");
  inn.innerHTML=`${n>1?`<span class="lb-count" id="lbCount" aria-live="polite"></span>`:""}
    <div class="lb-track" id="lbTrack" tabindex="-1">${sl.map((x,k)=>`<div class="lb-slide${x.type==="video"?" video":""}" role="group" aria-label="Slide ${k+1} sur ${n}">${lbIdle(x,false)}</div>`).join("")}</div>
    ${n>1?`<button class="lb-nav prev" id="lbPrev" type="button" aria-label="Slide précédente">‹</button><button class="lb-nav next" id="lbNext" type="button" aria-label="Slide suivante">›</button>`:""}
    <p class="vbox-cap">${esc(t.subject||"")}</p>`;
  const tr=$("lbTrack"), slides=[...tr.children];
  const me=lb={i:-1,n,go:null};
  const show=k=>{
    lb.i=k;
    slides.forEach((s,j)=>{
      if(j>=k-1&&j<=k+1){const im=s.querySelector("img[data-src]");if(im){im.src=im.dataset.src;im.removeAttribute("data-src");}}
      if(sl[j].type==="video"){if(j===k)lbVideoOn(s,sl[j]);else lbVideoOff(s,sl[j]);}
    });
    if($("lbCount"))$("lbCount").textContent="Slide "+(k+1)+" / "+n;
    if($("lbPrev"))$("lbPrev").disabled=k<=0;
    if($("lbNext"))$("lbNext").disabled=k>=n-1;
    // Le bouton désactivé perdrait le focus : on le rend à la visionneuse pour garder les flèches du clavier
    if(root.activeElement&&root.activeElement.disabled)tr.focus({preventScroll:true});
  };
  const go=k=>{k=Math.max(0,Math.min(n-1,k));tr.scrollTo({left:k*tr.clientWidth,behavior:reduceMotion()?"auto":"smooth"});};
  lb.go=go;
  let raf=0;
  tr.addEventListener("scroll",()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>{if(lb!==me)return;const k=Math.round(tr.scrollLeft/Math.max(1,tr.clientWidth));if(k!==me.i)show(k);});},{passive:true});
  if($("lbPrev"))$("lbPrev").onclick=()=>go(me.i-1);
  if($("lbNext"))$("lbNext").onclick=()=>go(me.i+1);
  if(!box.open)box.showModal();
  tr.scrollLeft=i*tr.clientWidth;
  show(i);
  tr.focus({preventScroll:true});
}
$("vboxClose").onclick=()=>$("vbox").close();
$("vbox").addEventListener("keydown",e=>{
  if(lb&&lb.story){
    if(e.key==="ArrowLeft"){e.preventDefault();lb.prev();}
    else if(e.key==="ArrowRight"){e.preventDefault();lb.next();}
    else if(e.key===" "&&!e.target.closest("[data-end],#stPause,#stMute")){e.preventDefault();lb.toggle();}
    return;
  }
  if(!lb||lb.n<2||e.target.tagName==="VIDEO")return;
  if(e.key==="ArrowLeft"){e.preventDefault();lb.go(lb.i-1);}else if(e.key==="ArrowRight"){e.preventDefault();lb.go(lb.i+1);}
});
// Un clic à côté du visuel ferme la visionneuse
$("vbox").addEventListener("click",e=>{const el=e.target;if(el===$("vbox")||el===$("vboxIn")||el.classList.contains("lb-track")||el.classList.contains("lb-slide")||el.classList.contains("st-stage"))$("vbox").close();});
$("vbox").addEventListener("close",()=>{
  if(lb&&lb.stop)lb.stop();
  $("vboxIn").classList.remove("story");
  $$("#vboxIn video").forEach(v=>{v.pause();v.removeAttribute("src");v.load();});
  $("vboxIn").innerHTML="";
  // La fiche se place sur la dernière slide regardée
  if(lb&&lb.i>=0&&$("dlg").open&&viewerGo)viewerGo(lb.i);
  lb=null;
});
$("dlg").addEventListener("click",e=>{if(e.target===$("dlg"))$("dlg").close();});

/* ---------- lecteur de stories : écran après écran, comme sur Instagram ---------- */
// Une image reste 5 s, une vidéo jusqu'à sa fin ; toucher à droite passe à l'écran suivant, à gauche revient,
// garder le doigt appuyé met en pause. À la fin de la séquence, le client la valide ou demande des modifications.
const STORY_MS=5000;
const ICO={
  pause:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
  play:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
  replay:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" fill="currentColor"/></svg>',
  sound:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a4.5 4.5 0 0 1 0 7M18.5 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  muted:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4zM16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
let stMuted=false;
function openStory(t,i){
  const sl=slidesOf(t), n=sl.length; if(!n)return;
  i=Math.max(0,Math.min(n-1,i||0));
  const box=$("vbox"), inn=$("vboxIn");
  if(lb&&lb.stop)lb.stop();
  inn.classList.add("story");
  inn.innerHTML=`<div class="st-stage">
    <button class="lb-nav prev" id="lbPrev" type="button" aria-label="Écran précédent">‹</button>
    <div class="st-frame" id="stFrame" tabindex="-1" role="group" aria-roledescription="story" aria-label="${esc(t.subject)}">
      <div class="st-bars" aria-hidden="true">${sl.map(()=>"<span><i></i></span>").join("")}</div>
      <div class="st-head"><span class="st-tx"><b>${esc(t.subject)}</b><small>${esc(longLabel(t.date))} · <span id="stNum"></span></small></span><button class="st-btn" id="stMute" type="button" hidden></button><button class="st-btn" id="stPause" type="button"></button></div>
      <div class="st-media" id="stMedia"></div>
      <button class="st-tap back" id="stTapPrev" type="button" aria-label="Écran précédent"></button>
      <button class="st-tap fwd" id="stTapNext" type="button" aria-label="Écran suivant"></button>
      <div class="st-end" id="stEnd" hidden></div>
    </div>
    <button class="lb-nav next" id="lbNext" type="button" aria-label="Écran suivant">›</button>
  </div>`;
  const frame=$("stFrame"), media=$("stMedia"), endEl=$("stEnd"), bars=[...inn.querySelectorAll(".st-bars i")];
  const me=lb={i:-1,n,story:true};
  let t0=0, acc=0, paused=false, done=false, raf=0, vid=null, holdT=0, holding=false, heldUntil=0;
  const setBars=(k,p)=>bars.forEach((b,j)=>{b.style.width=(j<k?100:j>k?0:Math.round(Math.min(1,p)*1000)/10)+"%";});
  const paintPause=()=>{const b=$("stPause");b.innerHTML=done?ICO.replay:paused?ICO.play:ICO.pause;b.setAttribute("aria-label",done?"Revoir la story":paused?"Reprendre":"Pause");};
  const paintMute=()=>{const b=$("stMute");b.innerHTML=stMuted?ICO.muted:ICO.sound;b.setAttribute("aria-label",stMuted?"Activer le son":"Couper le son");};
  const unload=()=>{if(vid){vid.pause();vid.removeAttribute("src");vid.load();vid=null;}};
  const play=()=>{
    const v=vid; if(!v)return;
    const p=v.play();
    // Son refusé par le navigateur : la vidéo repart sans le son (le bouton permet de le remettre).
    if(p&&p.catch)p.catch(()=>{if(lb!==me||vid!==v)return;if(!v.muted){v.muted=stMuted=true;paintMute();v.play().catch(()=>{if(vid===v){paused=true;paintPause();}});}else{paused=true;paintPause();}});
  };
  const tick=()=>{
    if(lb!==me||done)return;
    const p=vid?(vid.duration?vid.currentTime/vid.duration:0):(acc+(paused?0:performance.now()-t0))/STORY_MS;
    setBars(me.i,p);
    if(!vid&&!paused&&p>=1){next();return;}
    raf=requestAnimationFrame(tick);
  };
  const show=k=>{
    unload(); done=false; paused=false; endEl.hidden=true; endEl.innerHTML="";
    me.i=k; acc=0; t0=performance.now();
    const x=sl[k];
    $("stNum").textContent=(k+1)+" / "+n;
    $("lbPrev").disabled=k<=0; $("lbNext").disabled=false;
    if(x.type==="video"){
      media.innerHTML=`<video playsinline preload="auto" poster="${esc(x.full)}" src="${esc(x.video)}"></video>`;
      const v=vid=media.querySelector("video"); v.muted=stMuted;
      v.addEventListener("ended",()=>{if(vid===v)next();});
      v.addEventListener("error",()=>{if(vid!==v)return;vid=null;media.innerHTML=`<img alt="" src="${esc(x.full)}"><p class="vbox-err st-err">Ce navigateur ne sait pas lire cette vidéo. <a href="${esc(x.video)}" download>Télécharger la vidéo</a></p>`;acc=0;t0=performance.now();});
      play();
    }else{
      media.innerHTML=`<img alt="" src="${esc(x.full)}">`;
    }
    const nx=sl[k+1]; if(nx){const im=new Image();im.src=nx.full;}
    $("stMute").hidden=x.type!=="video";
    paintPause(); paintMute(); setBars(k,0);
    cancelAnimationFrame(raf); raf=requestAnimationFrame(tick);
    const ae=root.activeElement; if(!ae||ae.disabled||!inn.contains(ae))frame.focus({preventScroll:true});
  };
  const finish=()=>{
    done=true; cancelAnimationFrame(raf); setBars(n,0); paintPause();
    $("lbNext").disabled=true;
    const r=reviews[t.id]||{}, here=$("dlg").open&&openId===t.id&&!!$("rok");
    endEl.innerHTML=`<p class="st-end-t">${r.validated?"Story validée ✓":"Fin de la story"}</p>`
      +(here&&!r.validated?`<p class="st-end-q">${r.changes?"Des modifications sont demandées. Tout est bon maintenant ?":"Tout est bon pour vous ?"}</p><button class="btn st-ok" type="button" data-end="ok">✓ Valider la story</button><button class="btn st-fix" type="button" data-end="fix">✎ Demander des modifications</button>`:"")
      +`<button class="btn ghost st-again" type="button" data-end="replay">↺ Revoir</button>`;
    endEl.hidden=false;
    const b=endEl.querySelector("button"); if(b)b.focus({preventScroll:true});
  };
  function next(){if(done)return;if(me.i<n-1)show(me.i+1);else finish();}
  const prev=()=>{if(done){show(n-1);return;}show(Math.max(0,me.i-1));};
  const setPaused=v=>{
    if(done||v===paused)return;
    paused=v;
    if(v){acc+=performance.now()-t0;if(vid)vid.pause();}else{t0=performance.now();if(vid)play();}
    paintPause();
  };
  me.next=next; me.prev=prev; me.go=k=>show(Math.max(0,Math.min(n-1,k)));
  me.toggle=()=>{if(done)show(0);else setPaused(!paused);};
  me.pause=()=>setPaused(true);
  me.stop=()=>{cancelAnimationFrame(raf);clearTimeout(holdT);unload();};
  $("stPause").onclick=()=>me.toggle();
  $("stMute").onclick=()=>{stMuted=!stMuted;if(vid)vid.muted=stMuted;paintMute();if(vid&&!paused&&vid.paused)play();};
  $("lbPrev").onclick=prev; $("lbNext").onclick=next;
  // Toucher : à droite l'écran suivant, à gauche le précédent ; appui long : pause tant que le doigt reste posé.
  frame.addEventListener("pointerdown",e=>{if(!e.target.classList.contains("st-tap"))return;clearTimeout(holdT);holdT=setTimeout(()=>{holding=true;setPaused(true);},260);});
  const release=()=>{clearTimeout(holdT);if(holding){holding=false;heldUntil=performance.now()+400;setPaused(false);}};
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>frame.addEventListener(ev,release));
  frame.addEventListener("contextmenu",e=>{if(e.target.classList.contains("st-tap"))e.preventDefault();});
  $("stTapPrev").onclick=()=>{if(performance.now()<heldUntil)return;prev();};
  $("stTapNext").onclick=()=>{if(performance.now()<heldUntil)return;next();};
  endEl.addEventListener("click",e=>{
    const b=e.target.closest("[data-end]"); if(!b)return;
    const a=b.dataset.end;
    if(a==="replay"){show(0);return;}
    box.close();
    const c=$(a==="ok"?"rok":"rfix");
    if(c&&!c.checked){c.checked=true;c.dispatchEvent(new Event("change"));}
    if(a==="fix"&&$("rnote"))$("rnote").focus();
    if(a==="ok")setStatus("Story validée ✓");
  });
  if(!box.open)box.showModal();
  show(i);
}
document.addEventListener("visibilitychange",()=>{if(document.hidden&&lb&&lb.pause)lb.pause();});

function fillSheet(id,refresh){
  const t=tiles.find(x=>x.id===id); if(!t){$("dlg").close();return;}
  const r=reviews[id]||{};
  // pendant une saisie, ne pas écraser les champs en cours
  const ae=root.activeElement;
  if(refresh&&ae&&$("sheet").contains(ae)&&(ae.tagName==="TEXTAREA"||/^(text|url|date|time)$/.test(ae.type||"")))return;
  const old=$("viewer"), keep=old&&old.dataset.key===viewerKey(t)?old:null;
  const st=isStory(t), ns=slidesOf(t).length;
  const others=todoAll().filter(x=>x.id!==id);
  $("sheet").innerHTML=`
  <div class="col media" id="mediacol">
    <div id="vslot"></div>
    ${st&&ns?`<button class="btn splay" id="splay" type="button">▶ Regarder la story${ns>1?" ("+ns+" écrans)":""}</button>`:""}
    ${canArrange?stripHtml(t):""}
  </div>
  <div class="col">
    <div>
      ${st?'<span class="skind">Story</span>':""}
      <p class="when">${esc(longLabel(t.date))}</p>
      <h2 id="dlgTitle">${esc(t.subject)}</h2>
    </div>
    ${canManage?`
    <div class="row">
      <div class="field" style="flex:0 0 170px"><label for="fdate">Date</label><input id="fdate" type="date" value="${esc(t.date)}"></div>
      <div class="field" style="flex:1 1 200px"><label for="fsubj">${st?"Titre de la story":"Titre du post"}</label><input id="fsubj" type="text" value="${esc(t.subject)}"></div>
    </div>
    ${st?"":`<label class="check"><input type="checkbox" id="fclient" ${t.kind==="client"?"checked":""}> ${esc(clientLabel())}</label>
    <div class="field">
      <span class="lab">Format</span>
      <div class="status-pick" role="radiogroup" aria-label="Format">
        ${Object.entries(FMT).map(([v,l])=>`<label><input type="radio" name="fformat" value="${v}" ${formatOf(t)===v?"checked":""}> ${l}</label>`).join("")}
      </div>
    </div>`}`:(formatOf(t)?`<p class="meta" style="margin:0">Format : ${FMT[formatOf(t)]}</p>`:"")}
    ${formatOf(t)==="single"||(!canManage&&!t.folder)?"":`<div class="field">
      <span class="lab">${linkInfo(t).lab}${canManage?" (facultatif)":""}</span>
      ${t.folder?`<a class="foldercard" href="${esc(t.folder)}" target="_blank" rel="noopener">${linkInfo(t).big}<span>${linkInfo(t).label}</span></a>`:(canManage?"":'<span class="meta">Aucun lien ajouté.</span>')}
      ${canManage?`<input id="ffolder" type="url" placeholder="${linkInfo(t).ph}" value="${esc(t.folder||"")}" aria-label="${linkInfo(t).lab}">`:""}
    </div>`}
    ${captionHtml(t)}
    ${t.kind==="client"?`<p class="meta" style="margin:0">Post « ${esc(clientLabel().toLowerCase())} » : pas de validation nécessaire.</p>`:`<div class="box">
      <h3>${st?"Validation de la story":"Validation"}</h3>
      ${st?`<p class="meta" style="margin:0">${canManage?"Le client regarde la séquence en entier puis la valide d'un coup.":"Regardez la séquence en entier, puis validez-la d'un coup ou demandez des modifications."}</p>`:""}
      <div class="status-pick">
        <label class="ok"><input type="checkbox" id="rok" ${r.validated?"checked":""}> ✓ ${st?"Validée":"Validé"}</label>
        <label class="fix"><input type="checkbox" id="rfix" ${r.changes&&!r.validated?"checked":""}> ✎ Modifications</label>
      </div>
      <span class="meta" id="rmeta">${r.at?"Mis à jour"+(r.byName?" par "+esc(r.byName):"")+" le "+when(r.at):""}</span>
      ${others.length?`<button class="btn ghost sm next" id="rnext" type="button">${isStory(others[0])?"Story suivante à valider →":"Publication suivante à valider →"}</button>`:""}
    </div>`}
    ${mcBoxHtml(t)}
    ${commentsHtml(t)}
    ${canManage?`<div class="confirm" id="delzone">${confirmDel?`${st?"Supprimer cette story et ses écrans ?":"Supprimer ce post et son visuel ?"}${mcLive(t)?(st?" Elle sera aussi retirée de Metricool.":" Il sera aussi retiré de Metricool."):""} <button class="btn danger sm" id="delyes" type="button">Oui, supprimer</button><button class="btn ghost sm" id="delno" type="button">Annuler</button>`:`<button class="btn danger sm" id="del" type="button">${st?"Supprimer la story":"Supprimer le post"}</button>`}</div>`:""}
  </div>`;
  mountViewer(t,keep);
  const th=$("thread"); if(th)th.scrollTop=th.scrollHeight;
  wireSheet(t);
}
// Légende Instagram : l'agence l'écrit, le client la lit et la valide avec le visuel. Pas de légende pour une story.
function captionHtml(t){
  if(isStory(t)||t.kind==="client")return"";
  if(canManage)return `<div class="field"><label for="fcap">Légende <span class="capn" id="fcapn">${(t.caption||"").length} / 2200</span></label><textarea id="fcap" class="cap" maxlength="2200" placeholder="Le texte du post sur Instagram. Le client le lit et le valide avec le visuel.">${esc(t.caption||"")}</textarea></div>`;
  return t.caption?`<div class="field"><span class="lab">Légende</span><p class="captext">${esc(t.caption)}</p></div>`:"";
}
// Programmation dans Metricool, sur la marque de l'espace : visible de l'agence seulement.
function mcBoxHtml(t){
  if(t.kind==="client"||(!MC&&MC_SETUP===null))return"";
  const st=isStory(t), s=t.sched, n=slidesOf(t).length, what=st?"la story":"le post", e=st?"e":"";
  let h=`<div class="box mc" id="mcbox"><h3>Programmation Metricool</h3>`;
  if(!MC)return h+`<p class="meta" style="margin:0">Metricool n'est pas encore connecté. Colle ton identifiant (userId) et ton jeton API dans <a href="${esc(MC_SETUP)}" target="_blank" rel="noopener">Espace client → Réglages → Metricool</a>, puis choisis la marque de cet espace : le bouton « Programmer » apparaîtra ici dès que ${what} sera validé${e}.</p></div>`;
  if(!MC.blog)return h+`<p class="meta" style="margin:0">Choisis la marque Metricool de cet espace pour programmer ses posts : <a href="${esc(BOOT.admin)}" target="_blank" rel="noopener">réglages de l'espace</a>.</p></div>`;
  if(mcBusy===t.id)return h+`<p class="meta" style="margin:0"><span class="spin"></span> Envoi à Metricool…</p></div>`;
  if(s){
    h+=`<p class="mcok">${s.draft?`Envoyé${e} en brouillon pour le`:`✓ Programmé${e} le`} <b>${esc(longLabel(s.date))} à ${esc(hm(s.time))}</b> sur <b>${esc(s.brand)}</b>${s.n>1?` · ${s.n} stories`:""}</p>`;
    if(s.past)return h+`<p class="meta" style="margin:0">Date passée : ${what} est normalement en ligne. <a href="${esc(s.planner)}" target="_blank" rel="noopener">Ouvrir Metricool ↗</a></p></div>`;
    const ch={date:"la date",media:st?"les écrans":"les visuels",caption:"la légende"};
    if(s.changed.length)h+=`<p class="mcwarn">Modifié depuis la programmation : ${s.changed.map(k=>ch[k]).join(", ")}. Reprogramme pour mettre Metricool à jour.</p>`;
    if(stateOf(t)!=="ok")h+=`<p class="mcwarn">Le client a retiré sa validation depuis : vérifie ${what} dans Metricool, ou annule la programmation.</p>`;
    h+=mcAsk?`<div class="confirm">Retirer ${what} de Metricool ? <button class="btn danger sm" id="mcyes" type="button">Oui, retirer</button><button class="btn ghost sm" id="mcno" type="button">Non</button></div>`
      :`<div class="mcrow">${stateOf(t)==="ok"&&n?`<label class="mct">Heure <input type="time" id="mctime" value="${esc(s.time)}"></label><button class="btn sm${s.changed.length?"":" ghost"}" id="mcgo" type="button">Reprogrammer</button>`:""}<button class="linkbtn" id="mccancel" type="button">Annuler la programmation</button><a class="linkbtn" href="${esc(s.planner)}" target="_blank" rel="noopener">Ouvrir Metricool ↗</a></div>`;
    return h+`</div>`;
  }
  if(stateOf(t)!=="ok")return h+`<p class="meta" style="margin:0">Le bouton « Programmer » apparaît quand ${what} est validé${e}.</p></div>`;
  if(!n)return h+`<p class="meta" style="margin:0">Ajoute d'abord ${st?"les écrans":"les visuels"}.</p></div>`;
  if(String(t.date)<todayIso)return h+`<p class="meta" style="margin:0">La date de ${what} est passée : change-la pour ${st?"la":"le"} programmer.</p></div>`;
  h+=`<div class="mcrow"><label class="mct">Heure <input type="time" id="mctime" value="${esc(MC.time||"18:00")}"></label><label class="check"><input type="checkbox" id="mcdraft"> Brouillon</label><button class="btn sm" id="mcgo" type="button">Programmer</button></div>`;
  h+=`<p class="meta" style="margin:0">Le ${esc(longLabel(t.date))} sur <b>${esc(MC.brand)}</b>${st&&n>1?` : ${n} stories, à une minute d'écart`:""}.${!st&&!String(t.caption||"").trim()?" Pas encore de légende : le post partira sans texte.":""}</p>`;
  return h+`</div>`;
}
async function mcSchedule(id,time,draft){
  mcBusy=id; rerender();
  const res=await write(()=>api("tiles/"+id+"/schedule",{body:{time,draft}}).catch(e=>({err:e})));
  mcBusy=null;
  if(res&&res.tile)putTile(res.tile);
  rerender();
  return res;
}
function commentHtml(c){
  const del=c.canDel&&!c.pending?(cdelAsk===c.id
    ?`<span class="confirm">Supprimer ce commentaire ? <button class="btn danger sm" type="button" data-cyes="${esc(c.id)}">Oui, supprimer</button><button class="btn ghost sm" type="button" data-cno>Annuler</button></span>`
    :`<button class="linkbtn cdel" type="button" data-cdel="${esc(c.id)}">Supprimer</button>`):"";
  return `<li class="cmt ${c.role==="agency"?"agency":"client"}${c.own?" own":""}${c.pending?" pending":""}">
    <div class="chead"><b>${esc(c.by||roleName(c.role))}</b><span class="role">${esc(roleName(c.role))}</span><time>${c.pending?"envoi…":esc(when(c.at))}</time></div>
    <p>${esc(c.body)}</p>${del}
  </li>`;
}
function commentsHtml(t){
  const cl=commentsOf(t.id);
  return `<div class="box comments" id="cbox">
    <h3>Commentaires${cl.length?` <span class="cnum">${cl.length}</span>`:""}</h3>
    ${cl.length?`<ol class="thread" id="thread">${cl.map(commentHtml).join("")}</ol>`:`<p class="meta" style="margin:0">Aucun commentaire pour l'instant.</p>`}
    <div class="field"><label for="rnote">Votre commentaire</label><textarea id="rnote" maxlength="4000" placeholder="${canManage?"Une précision pour le client, une réponse…":"Ce qui est à modifier, une question…"}">${esc(drafts[t.id]||"")}</textarea></div>
    <div class="row"><button class="btn" id="rsave" type="button">Enregistrer</button><span class="meta">Signé ${esc(BOOT.user.author||BOOT.user.name)} · ${esc(roleName(ME_ROLE))}</span></div>
  </div>`;
}
// Changer la date d'un post le range aussi à sa place dans le feed : calendrier et grille restent d'accord.
function moveToDate(id,iso){
  const t=tiles.find(x=>x.id===id); if(!t||!iso||t.date===iso)return null;
  return patchTile(id,{date:iso,pos:posFor(iso,id)});
}
function patchTile(id,patch){
  const t=tiles.find(x=>x.id===id); if(t)Object.assign(t,patch); rerender();
  return write(()=>api("tiles/"+id,{body:patch})).then(res=>{if(res&&res.tile){putTile(res.tile);rerender();}return res;});
}
async function saveReview(id){
  const body={validated:$("rok").checked,changes:$("rfix").checked};
  reviews[id]={...(reviews[id]||{}),...body}; rerender();
  const res=await write(()=>api("tiles/"+id+"/review",{body}));
  if(res&&res.review){reviews[id]=res.review; rerender();}
  return res;
}
// Le commentaire s'affiche tout de suite ; s'il ne part pas, il revient dans le champ de saisie.
async function postComment(id){
  const ta=$("rnote"), body=(ta?ta.value:drafts[id]||"").trim();
  if(!body)return {empty:true};
  const tmp={id:"envoi-"+Date.now(),by:BOOT.user.author||BOOT.user.name,role:ME_ROLE,body,at:Date.now(),own:true,pending:true};
  comments[id]=[...commentsOf(id),tmp]; delete drafts[id]; if(ta)ta.value=""; rerender();
  const res=await write(()=>api("tiles/"+id+"/comments",{body:{body}}));
  const rest=commentsOf(id).filter(c=>c.id!==tmp.id);
  if(res&&res.comment)comments[id]=[...rest,res.comment];
  else{comments[id]=rest;drafts[id]=body;}
  rerender();
  return res;
}
async function deleteComment(id,cid){
  const keep=commentsOf(id); comments[id]=keep.filter(c=>c.id!==cid); cdelAsk=null; rerender();
  const res=await write(()=>api("comments/"+cid+"/delete"));
  if(!res){comments[id]=keep;rerender();}
}
// Colonne des visuels : ajouter (bouton + ou fichiers glissés), remplacer, retirer, changer l'ordre.
let sDrag=null;
function wireMedia(t){
  const id=t.id, col=$("mediacol"), sl=slidesOf(t);
  const cur=()=>sl[Math.min(vIdx,sl.length-1)];
  if($("sadd"))$("sadd").onclick=()=>pick(id);
  const acts=$("slideacts");
  if(acts)acts.addEventListener("click",e=>{
    const b=e.target.closest("[data-act]"); if(!b)return; const x=cur(); if(!x)return;
    const a=b.dataset.act;
    if(a==="rep")pick(id,x.id);
    else if(a==="rm"){rmAsk=x.id;acts.innerHTML=actsHtml(t);}
    else if(a==="rmno"){rmAsk=null;acts.innerHTML=actsHtml(t);}
    else if(a==="rmyes")removeSlide(id,x.id);
  });
  col.addEventListener("dragover",e=>{if(hasFiles(e)){e.preventDefault();e.dataTransfer.dropEffect="copy";col.classList.add("file-over");}});
  col.addEventListener("dragleave",e=>{if(!col.contains(e.relatedTarget))col.classList.remove("file-over");});
  col.addEventListener("drop",e=>{col.classList.remove("file-over");if(!hasFiles(e))return;e.preventDefault();const fs=[...e.dataTransfer.files];if(fs.length)addFiles(id,fs);});
  $$("#strip .sthumb[data-sid]").forEach((el,i)=>{
    const sid=el.dataset.sid;
    el.addEventListener("click",()=>{if(viewerGo)viewerGo(i);});
    el.addEventListener("dragstart",e=>{sDrag=sid;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","visuel:"+sid);el.classList.add("dragging");});
    el.addEventListener("dragend",()=>{sDrag=null;el.classList.remove("dragging");$$(".sthumb.over").forEach(x=>x.classList.remove("over"));});
    el.addEventListener("dragover",e=>{if(hasFiles(e)||(sDrag&&sDrag!==sid)){e.preventDefault();e.stopPropagation();el.classList.add("over");}});
    el.addEventListener("dragleave",()=>el.classList.remove("over"));
    el.addEventListener("drop",e=>{
      e.preventDefault(); e.stopPropagation(); el.classList.remove("over"); col.classList.remove("file-over");
      if(hasFiles(e)){const f=e.dataTransfer.files[0];if(f)addFiles(id,[f],{replace:sid});return;}
      if(sDrag&&sDrag!==sid){const ids=sl.map(x=>x.id),from=ids.indexOf(sDrag);ids.splice(from,1);ids.splice(i,0,sDrag);vIdx=i;orderSlides(id,ids);}
      sDrag=null;
    });
  });
}
function wireSheet(t){
  const id=t.id, on=(i,ev,fn)=>{const el=$(i);if(el)el.addEventListener(ev,fn);};
  if(canArrange)wireMedia(t);
  on("fdate","change",e=>{if(e.target.value)moveToDate(id,e.target.value);});
  on("fsubj","change",e=>{const v=e.target.value.trim();if(v&&v!==t.subject)patchTile(id,{subject:v});});
  on("fsubj","keydown",e=>{if(e.key==="Enter"){e.preventDefault();e.target.blur();}});
  on("fclient","change",e=>patchTile(id,{kind:e.target.checked?"client":"feed"}));
  // La légende s'enregistre pendant la frappe (après une courte pause) et en quittant le champ.
  let capT=null;
  const saveCap=()=>{clearTimeout(capT);const el=$("fcap");if(!el)return;const v=el.value;const cur=tiles.find(x=>x.id===id);if(cur&&v!==(cur.caption||""))patchTile(id,{caption:v});};
  on("fcap","input",e=>{const c=$("fcapn");if(c)c.textContent=e.target.value.length+" / 2200";clearTimeout(capT);capT=setTimeout(saveCap,900);});
  on("fcap","change",saveCap);
  on("mcgo","click",async()=>{
    const time=$("mctime")?$("mctime").value:"", draft=!!($("mcdraft")&&$("mcdraft").checked);
    if(!/^\d{2}:\d{2}$/.test(time)){setStatus("Choisis une heure de publication.",true);return;}
    saveCap();
    const res=await mcSchedule(id,time,draft);
    if(res&&res.err){setStatus(errMsg(res.err),true);return;}
    if(res&&res.tile){const s=res.tile.sched||{};setStatus(res.warn||((s.draft?"Envoyé en brouillon dans Metricool":"Programmé dans Metricool")+" : "+longLabel(s.date)+" à "+hm(s.time)+" ✓"),!!res.warn);}
  });
  on("mccancel","click",()=>{mcAsk=true;fillSheet(id,false);});
  on("mcno","click",()=>{mcAsk=false;fillSheet(id,false);});
  on("mcyes","click",async()=>{
    mcAsk=false; mcBusy=id; fillSheet(id,false);
    const res=await write(()=>api("tiles/"+id+"/unschedule").catch(e=>({err:e})));
    mcBusy=null;
    if(res&&res.tile)putTile(res.tile);
    rerender();
    if(res&&res.err)setStatus(errMsg(res.err),true);
    else if(res)setStatus("Programmation annulée : retiré de Metricool.");
  });
  root.querySelectorAll('input[name="fformat"]').forEach(r=>r.addEventListener("change",e=>{if(e.target.checked)patchTile(id,{format:e.target.value});}));
  on("ffolder","change",e=>{const v=e.target.value.trim();if(v&&!/^https?:\/\//i.test(v)){setStatus("Colle un lien complet qui commence par https://",true);return;}patchTile(id,{folder:v||null});});
  // « Validé » et « Modifications » s'enregistrent en un clic (la fiche reste ouverte) ;
  // « Modifications » place le curseur dans le commentaire ; « Enregistrer » publie le commentaire et ferme la fiche.
  const pickStatus=async e=>{
    const other=$(e.target.id==="rok"?"rfix":"rok"); if(e.target.checked&&other)other.checked=false;
    if(e.target.id==="rfix"&&e.target.checked&&$("rnote"))$("rnote").focus();
    const res=await saveReview(id);
    const m=$("rmeta"); if(res&&m&&openId===id){m.textContent="Enregistré ✓";m.className="meta saved";}
  };
  on("rok","change",pickStatus);
  on("rfix","change",pickStatus);
  on("rnote","input",e=>{drafts[id]=e.target.value;});
  on("rsave","click",async e=>{
    e.target.disabled=true;
    const res=await postComment(id);
    if(res&&res.empty){if(openId===id)$("dlg").close();return;}
    if(res){if(openId===id)$("dlg").close();setStatus("Commentaire publié ✓");}
    else if($("rsave"))$("rsave").disabled=false;
  });
  on("thread","click",e=>{
    const b=e.target.closest("button"); if(!b)return;
    if(b.dataset.cdel){cdelAsk=b.dataset.cdel;fillSheet(id,false);}
    else if(b.hasAttribute("data-cno")){cdelAsk=null;fillSheet(id,false);}
    else if(b.dataset.cyes)deleteComment(id,b.dataset.cyes);
  });
  on("rnext","click",()=>{const n=todoAll().find(x=>x.id!==id);if(!n)return;if(isStory(n))openStoryCard(n.id);else openSheet(n.id);});
  on("splay","click",()=>{const cur=tiles.find(x=>x.id===id);if(cur)openStory(cur,0);});
  on("del","click",()=>{confirmDel=true;fillSheet(id,false);});
  on("delno","click",()=>{confirmDel=false;fillSheet(id,false);});
  on("delyes","click",async()=>{
    $("dlg").close();
    const keep=tiles; tiles=tiles.filter(x=>x.id!==id); delete reviews[id]; delete comments[id]; rerender();
    const res=await write(()=>api("tiles/"+id+"/delete"));
    if(!res){tiles=keep;rerender();}
    else if(res.warn)setStatus(res.warn,true);
  });
}

/* ---------- réglages du feed ---------- */
function applySettings(){
  const c=settings.color||"#2f5d62", r=settings.ratio||"3/4";
  host.style.setProperty("--client",c);
  host.style.setProperty("--ratio",r);
  if($("ccolor"))$("ccolor").value=c;
  if($("r34")){$("r34").setAttribute("aria-pressed",String(r==="3/4")); $("r11").setAttribute("aria-pressed",String(r==="1/1"));}
  $$(".clabel").forEach(x=>x.textContent=clientLabel());
}
function saveSetting(patch){
  settings={...settings,...patch}; applySettings();
  write(()=>api("feeds/"+ID+"/settings",{body:patch})).then(res=>{if(res&&res.settings){settings=res.settings;applySettings();}});
}

/* ---------- feed : barre d'outils ---------- */
function wireFeed(){
  if(!$("v-feed"))return;
  $("ownerbar").hidden=!canManage;
  const vh=$("viewerhint"), touch=matchMedia("(hover: none) and (pointer: coarse)").matches;
  vh.hidden=false;
  vh.textContent=canManage?"Glisse une ou plusieurs images (carrousel) ou une vidéo sur un post, fais glisser un post pour le déplacer, clique pour ouvrir sa fiche."
    :touch?"Touchez une publication pour la valider ou la commenter."
    :canArrange?"Cliquez sur une publication pour la valider ou la commenter. Vous pouvez aussi glisser des images ou une vidéo sur un post, ou faire glisser un post pour changer l'ordre."
    :"Cliquez sur une publication pour la valider ou la commenter.";
  if(!canManage)return;
  $("r34").onclick=()=>saveSetting({ratio:"3/4"});
  $("r11").onclick=()=>saveSetting({ratio:"1/1"});
  let colorTimer=null;
  $("ccolor").addEventListener("input",e=>{host.style.setProperty("--client",e.target.value);clearTimeout(colorTimer);colorTimer=setTimeout(()=>saveSetting({color:e.target.value}),600);});
  $("xlsTpl").href=BOOT.template;
  $("xlsBtn").onclick=()=>$("xlsPicker").click();
  $("add").onclick=()=>{
    const first=inMonth(month)[0], [yy,mo]=month.split("-").map(Number);
    const d=first?dateOf(first.date):new Date(yy,mo-1,1);
    if(first&&d.getMonth()===mo-1&&d.getDate()<new Date(yy,mo,0).getDate())d.setDate(d.getDate()+1);
    addPost(isoOf(d),$("add"));
  };
  const delInfo=()=>{
    const m=$("delmonthSel").value, list=posts().filter(t=>monthOf(t)===m), withMedia=list.filter(t=>t.media).length;
    $("delmonthInfo").textContent=list.length+" post"+(list.length>1?"s":"")+(withMedia?", dont "+withMedia+" avec visuel,":"")+" ser"+(list.length>1?"ont supprimés":"a supprimé")+" avec les validations.";
  };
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
    const res=await write(()=>api("feeds/"+ID+"/delete-month",{body:{month:m}}));
    btn.disabled=false;
    if(res){
      tiles=tiles.filter(t=>isStory(t)||monthOf(t)!==m); settings={...settings,months:(settings.months||[]).filter(x=>x!==m)};
      $("delmonthPanel").hidden=true; rerender(); setStatus(res.warn||monthName(m)+" supprimé.",!!res.warn);
    }
  };
}

/* ---------- calendrier ---------- */
let calMonth=null;
function defaultCalMonth(){
  const ms=[...new Set([...posts(),...stories()].map(monthOf).filter(Boolean))].sort();
  if(!ms.length||ms.includes(thisMonth))return thisMonth;
  return ms.find(m=>m>thisMonth)||ms[ms.length-1];
}
function chipHtml(t){
  const st=stateOf(t), has=!!thumbUrl(t.media);
  const sto=isStory(t), cls=(t.kind==="client"?"client":st||"")+(sto?" story":"");
  const word=t.kind==="client"?clientLabel():mcStale(t)?"⚠ À reprogrammer":mcLive(t)?(t.sched.draft?"Brouillon ":"Programmé"+(sto?"e ":" "))+hm(t.sched.time):st==="ok"?(sto?"✓ Validée":"✓ Validé"):st==="fix"?"✎ À modifier":st==="todo"?"À valider":sto?"Écrans à venir":"Visuel à venir";
  return `<button class="chip ${cls}${mcLive(t)?" mc":""}" type="button" data-id="${t.id}"${canManage?' draggable="true"':""}>${has?`<img alt="" src="${esc(thumbUrl(t.media))}" loading="lazy" decoding="async">`:'<span class="ni"></span>'}<span class="tx"><b>${esc(t.subject)}</b><small>${sto?'<span class="sb">Story</span>':""}${esc(word)}${FMT[formatOf(t)]?" · "+FMT[formatOf(t)]:""}</small></span></button>`;
}
function renderCal(){
  if(!$("v-calendrier"))return;
  if(!calMonth)calMonth=defaultCalMonth();
  $("calTitle").textContent=monthName(calMonth);
  const [y,m]=calMonth.split("-").map(Number);
  const first=new Date(y,m-1,1), last=new Date(y,m,0);
  const start=new Date(first); start.setDate(1-((first.getDay()+6)%7));
  const end=new Date(last); end.setDate(last.getDate()+(6-((last.getDay()+6)%7)));
  const byDay={};
  [...feed(),...stories()].forEach(t=>{(byDay[t.date]=byDay[t.date]||[]).push(t);});
  let h=["lun.","mar.","mer.","jeu.","ven.","sam.","dim."].map(d=>`<div class="wd">${d}</div>`).join("");
  for(const d=new Date(start);d<=end;d.setDate(d.getDate()+1)){
    const iso=isoOf(d), out=d.getMonth()!==m-1, list=byDay[iso]||[];
    h+=`<div class="day${out?" out":""}${iso===todayIso?" today":""}" data-d="${iso}"><span class="num">${d.getDate()}</span>${canManage?`<button class="plus" type="button" data-add="${iso}" aria-label="Ajouter un post le ${esc(longLabel(iso))}">+</button>`:""}${list.map(chipHtml).join("")}</div>`;
  }
  $("cal").innerHTML=h;
  const monthPosts=[...feed(),...stories()].filter(t=>monthOf(t)===calMonth).sort((a,b)=>String(a.date).localeCompare(String(b.date))||(isStory(a)-isStory(b))||a.pos-b.pos);
  const days=[...new Set(monthPosts.map(t=>t.date))];
  $("agenda").innerHTML=days.length?days.map(iso=>{const d=dateOf(iso);return `<li><span class="ad">${d.getDate()}<small>${WD[d.getDay()]}</small></span><div class="ac">${monthPosts.filter(t=>t.date===iso).map(chipHtml).join("")}</div></li>`;}).join("")
    :`<li class="hint" style="display:block;padding:20px 0">Aucun post prévu en ${esc(monthName(calMonth).toLowerCase())}.</li>`;
  const n=s=>monthPosts.filter(t=>stateOf(t)===s).length;
  const nPosts=monthPosts.filter(t=>!isStory(t)).length, nStories=monthPosts.length-nPosts;
  $("calSum").innerHTML=monthPosts.length?`${nPosts||!nStories?`<span><b>${nPosts}</b> post${nPosts>1?"s":""} en ${esc(monthName(calMonth).toLowerCase())}</span>`:""}${nStories?`<span><b>${nStories}</b> stor${nStories>1?"ies":"y"}</span>`:""}${n("todo")?`<span><b>${n("todo")}</b> à valider</span>`:""}${n("fix")?`<span><b>${n("fix")}</b> à modifier</span>`:""}${n("ok")?`<span><b>${n("ok")}</b> validé${n("ok")>1?"s":""}</span>`:""}`
    :`<span>Aucun post prévu ce mois-ci.${canManage?" Clique sur le + d'un jour pour en ajouter un.":""}</span>`;
  if(canManage&&monthPosts.length)$("calSum").innerHTML+=`<span class="tipdrag">Glisse un post sur un autre jour pour changer sa date : le feed suit. Pour changer de mois, garde-le une seconde sur ‹ ou ›.</span>`;
  $("calAdd").hidden=!canManage;
  mcMonthBar(monthPosts);
  $$("#v-calendrier .chip").forEach(c=>{
    c.addEventListener("click",()=>openSheet(c.dataset.id));
    if(canManage){
      c.addEventListener("dragstart",e=>{calDrag=c.dataset.id;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",c.dataset.id);});
      c.addEventListener("dragend",()=>{calDrag=null;$$(".day.drop-over").forEach(x=>x.classList.remove("drop-over"));});
    }
  });
  $$("#cal [data-add]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();addPost(b.dataset.add,b);}));
  if(canManage)$$("#cal .day").forEach(day=>{
    day.addEventListener("dragover",e=>{if(calDrag){e.preventDefault();e.dataTransfer.dropEffect="move";day.classList.add("drop-over");}});
    day.addEventListener("dragleave",()=>day.classList.remove("drop-over"));
    day.addEventListener("drop",e=>{
      e.preventDefault(); day.classList.remove("drop-over");
      const id=calDrag; calDrag=null; stopFlip();
      if(e.dataTransfer.getData("text/plain")!==id)return; // autre chose qu'un post du calendrier (un fichier, par exemple)
      const t=tiles.find(x=>x.id===id), iso=day.dataset.d;
      if(t&&t.date!==iso){
        const other=monthOf(t)!==iso.slice(0,7);
        moveToDate(id,iso);
        if(isStory(t)){setStatus("Story « "+t.subject+" » déplacée au "+longLabel(iso)+".");return;}
        setStatus("« "+t.subject+" » déplacé au "+longLabel(iso)+(other?", et dans le feed de "+monthName(iso.slice(0,7)).toLowerCase():", et à sa place dans le feed")+".");
      }
    });
  });
}
// « Programmer les validés » : tous les posts et stories validés du mois, pas encore programmés, en une fois.
let mcRun=false;
function mcMonthBar(monthPosts){
  const b=$("calMc"), pnl=$("mcPanel"); if(!b||!pnl)return;
  const list=mcReady()?monthPosts.filter(mcCan):[];
  b.hidden=!list.length&&!mcRun;
  b.textContent="Programmer les validés ("+list.length+")";
  if(!pnl.hidden&&!mcRun)mcPanel(list);
}
function mcPanel(list){
  const pnl=$("mcPanel"), mn=monthName(calMonth).toLowerCase();
  if(!list.length){pnl.hidden=true;return;}
  const np=list.filter(t=>!isStory(t)).length, ns=list.length-np;
  const prev=$("mcAllTime")?$("mcAllTime").value:MC.time||"18:00", prevDraft=!!($("mcAllDraft")&&$("mcAllDraft").checked);
  pnl.innerHTML=`<p style="margin:0"><b>${impCount(np,ns)}</b> validé${list.length>1?"s":""} en ${esc(mn)}, à programmer sur <b>${esc(MC.brand)}</b> :</p>
    <ul class="mclist">${list.map(t=>`<li>${isStory(t)?'<span class="sb">Story</span>':""}${esc(label(t.date))} · ${esc(t.subject)}</li>`).join("")}</ul>
    <div class="mcrow"><label class="mct">Heure <input type="time" id="mcAllTime" value="${esc(prev)}"></label><label class="check"><input type="checkbox" id="mcAllDraft"${prevDraft?" checked":""}> Brouillon</label>
    <button class="btn sm" id="mcAllGo" type="button">Programmer ${impCount(np,ns)}</button><button class="btn ghost sm" id="mcAllNo" type="button">Annuler</button></div>
    <p class="meta" id="mcAllMsg" style="margin:0"></p>`;
  pnl.hidden=false;
  $("mcAllNo").onclick=()=>{pnl.hidden=true;};
  $("mcAllGo").onclick=async()=>{
    const time=$("mcAllTime").value, draft=$("mcAllDraft").checked;
    if(!/^\d{2}:\d{2}$/.test(time)){setStatus("Choisis une heure de publication.",true);return;}
    mcRun=true; $("mcAllGo").disabled=true; $("mcAllNo").disabled=true;
    let ok=0; const errs=[];
    for(let i=0;i<list.length;i++){
      const t=list[i];
      $("mcAllMsg").textContent="Envoi à Metricool… "+(i+1)+" / "+list.length;
      const res=await write(()=>api("tiles/"+t.id+"/schedule",{body:{time,draft}}).catch(e=>({err:e})));
      if(res&&res.tile){putTile(res.tile);ok++;}
      else errs.push("« "+t.subject+" » : "+(res&&res.err?errMsg(res.err):"échec"));
    }
    mcRun=false; pnl.hidden=true; rerender();
    setStatus((ok?ok+" programmé"+(ok>1?"s":"")+" dans Metricool ✓":"Rien n'a été programmé.")+(errs.length?" "+errs.length+" erreur"+(errs.length>1?"s":"")+" : "+errs.join(" · "):""),!!errs.length);
  };
}
if($("calMc"))$("calMc").onclick=()=>{
  const pnl=$("mcPanel");
  if(!pnl.hidden){pnl.hidden=true;return;}
  mcPanel([...feed(),...stories()].filter(t=>monthOf(t)===calMonth&&mcCan(t)).sort((a,b)=>String(a.date).localeCompare(String(b.date))));
};
let calDrag=null, flipTimer=null;
function stopFlip(){clearTimeout(flipTimer);flipTimer=null;$$("#v-calendrier .sq.drop-over").forEach(x=>x.classList.remove("drop-over"));}
if($("v-calendrier")){
  // Pendant qu'on glisse un post, le garder sur ‹ ou › fait passer au mois précédent ou suivant.
  [["calPrev",-1],["calNext",1]].forEach(([bid,step])=>{
    const b=$(bid);
    b.addEventListener("dragover",e=>{
      if(!calDrag)return; e.preventDefault(); e.dataTransfer.dropEffect="move"; b.classList.add("drop-over");
      if(!flipTimer)flipTimer=setTimeout(()=>{flipTimer=null;calMonth=addMonths(calMonth,step);renderCal();},650);
    });
    b.addEventListener("dragleave",stopFlip);
    b.addEventListener("drop",e=>{e.preventDefault();stopFlip();});
  });
  $("calPrev").onclick=()=>{calMonth=addMonths(calMonth,-1);renderCal();};
  $("calNext").onclick=()=>{calMonth=addMonths(calMonth,1);renderCal();};
  $("calToday").onclick=()=>{calMonth=thisMonth;renderCal();};
  $("calAdd").onclick=()=>{addPost(calMonth===thisMonth?todayIso:calMonth+"-01",$("calAdd"));};
}

/* ---------- stories : une séquence par jour, validée d'un bloc ---------- */
const SMKEY="fc-smonth-"+ID;
let smonth=store.get(SMKEY)||null;
function defaultStoryMonth(){
  const todo=storyTodo(); if(todo.length)return monthOf(todo[0]);
  const ms=[...new Set(stories().map(monthOf).filter(Boolean))].sort();
  if(!ms.length||ms.includes(thisMonth))return thisMonth;
  return ms.find(m=>m>thisMonth)||ms[ms.length-1];
}
function storyCard(t){
  const sl=slidesOf(t), n=sl.length, has=!!fullUrl(t.media), up=upsOf(t.id), upPrev=!has&&up.find(u=>u.preview), st=stateOf(t);
  const vids=sl.filter(x=>x.type==="video").length, nc=commentsOf(t.id).length;
  const img=has?`<img alt="" src="${esc(thumbUrl(t.media))}" loading="lazy" decoding="async">`:upPrev?`<img alt="" src="${esc(upPrev.preview)}">`
    :`<div class="ph"><span class="subj">${esc(t.subject)}</span><span>${canArrange?"Déposez les écrans de la story":"Écrans à venir"}</span></div>`;
  const stamp=st==="ok"?'<span class="stamp ok"><i>✓</i>Validée</span>':st==="fix"?'<span class="stamp fix"><i>✎</i>À modifier</span>':st==="todo"?'<span class="stamp todo"><i></i>À valider</span>':"";
  const aria=longLabel(t.date)+", story "+t.subject+(n?", "+n+" écran"+(n>1?"s":""):"")+({ok:", validée",fix:", à modifier",todo:", à valider"}[st]||"")+(nc?", "+nc+" commentaire"+(nc>1?"s":""):"");
  return `<div class="scard${has||upPrev?"":" empty"}${st==="ok"?" done":""}" role="button" tabindex="0" data-id="${t.id}" aria-label="${esc(aria)}">${img}`
    +(n>1?`<div class="sbars" aria-hidden="true">${sl.map(()=>"<i></i>").join("")}</div>`:"")
    +stamp+`<span class="snote">${mcTag(t)}${noteTag(t)}</span>`
    +`<span class="sfoot"><b>${esc(label(t.date))}</b><small>${esc(t.subject)}</small>${n?`<span class="sn">${n} écran${n>1?"s":""}${vids?" · "+vids+" vidéo"+(vids>1?"s":""):""}</span>`:""}</span>`
    +(up.length?`<div class="busy"><span class="spin"></span><span data-upt="${t.id}">${upLabel(t.id)}</span></div>`:"")+`</div>`;
}
// Le client qui ouvre une story la regarde d'abord en entier ; sa fiche (validation, commentaires) est juste derrière.
function openStoryCard(id){
  openSheet(id);
  const t=tiles.find(x=>x.id===id);
  if(!canManage&&t&&slidesOf(t).length)openStory(t,0);
}
function renderStories(){
  if(!$("v-stories"))return;
  const all=stories();
  if(!smonth||(!canManage&&!all.some(t=>monthOf(t)===smonth)))smonth=defaultStoryMonth();
  const set=new Set([...all.map(monthOf).filter(Boolean),smonth]);
  if(canManage){set.add(thisMonth);set.add(addMonths(thisMonth,1));}
  const ms=[...set].sort();
  $("smonths").innerHTML=ms.map(m=>{const todo=all.some(t=>monthOf(t)===m&&stateOf(t)==="todo");return `<button class="mtab" type="button" data-m="${m}" aria-pressed="${m===smonth}">${esc(monthName(m))}${todo?'<span class="mdot" title="Stories à valider"></span>':""}</button>`;}).join("");
  $("smonths").querySelectorAll("[data-m]").forEach(b=>b.onclick=()=>{smonth=b.dataset.m;store.set(SMKEY,smonth);renderStories();});
  const n=s=>all.filter(t=>stateOf(t)===s).length;
  $("scounts").innerHTML=`<li><b>${n("todo")}</b><span>à valider</span></li><li><b>${n("fix")}</b><span>à modifier</span></li><li><b>${n("ok")}</b><span>validée${n("ok")>1?"s":""}</span></li>`;
  const list=all.filter(t=>monthOf(t)===smonth), g=$("sgrid"), mn=esc(monthName(smonth).toLowerCase());
  g.innerHTML=list.length?list.map(storyCard).join("")
    :`<p class="hint sempty">${canManage?`Aucune story en ${mn} : clique sur « Ajouter une story », ou importe-les avec ton fichier Excel (« Story » dans la colonne Format).`:`Aucune story en ${mn}.`}</p>`;
  g.querySelectorAll(".scard").forEach(el=>{
    const id=el.dataset.id;
    el.addEventListener("click",e=>{if(e.target.closest(".folder-link"))return;openStoryCard(id);});
    el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openStoryCard(id);}});
    if(!canArrange)return;
    el.addEventListener("dragover",e=>{if(hasFiles(e)){e.preventDefault();e.dataTransfer.dropEffect="copy";el.classList.add("file-over");}});
    el.addEventListener("dragleave",()=>el.classList.remove("file-over"));
    el.addEventListener("drop",e=>{if(!hasFiles(e))return;e.preventDefault();el.classList.remove("file-over");const fs=[...e.dataTransfer.files];if(fs.length)addFiles(id,fs);});
  });
}
function wireStories(){
  if(!$("v-stories"))return;
  const touch=matchMedia("(hover: none) and (pointer: coarse)").matches;
  $("shint").textContent=canManage?"Une story, c'est la séquence d'une journée : glisse ses écrans (images ou vidéos) sur sa carte, dans l'ordre. Le client la regarde en entier, comme sur Instagram, puis la valide d'un coup."
    :(touch?"Touchez":"Cliquez sur")+" une story pour la regarder en entier, comme sur Instagram, puis validez-la ou demandez des modifications.";
  $("sownerbar").hidden=!canManage;
  if(!canManage)return;
  $("storyAdd").onclick=()=>{
    // Le premier jour libre du mois affiché (à partir d'aujourd'hui pour le mois en cours)
    const taken=new Set(stories().map(t=>t.date)), [yy,mo]=smonth.split("-").map(Number), last=new Date(yy,mo,0).getDate();
    let d=smonth===thisMonth?now.getDate():1;
    while(d<last&&taken.has(isoOf(new Date(yy,mo-1,d))))d++;
    addStory(isoOf(new Date(yy,mo-1,d)),$("storyAdd"));
  };
}

/* ---------- questionnaire ---------- */
// Réponses modifiées pas encore envoyées (qDirty) et en cours d'envoi (qSending) : elles priment sur celles du serveur.
let qDirty={}, qSending={}, qTimer=null;
const qVal=id=>id in qDirty?qDirty[id]:id in qSending?qSending[id]:((quiz&&quiz.answers&&quiz.answers[id])||"");
function qCount(){
  let total=0, done=0;
  (quiz.sections||[]).forEach(s=>s.questions.forEach(q=>{total++;if(String(qVal(q.id)).trim())done++;}));
  return {total,done};
}
function renderQuiz(){
  const el=$("quiz"); if(!el||!quiz)return;
  const sub=quiz.status==="submitted", {total,done}=qCount();
  let h=`<div class="head"><div><p class="eyebrow">pour bien démarrer</p><h2 class="h">Questionnaire <em>de démarrage</em></h2>
    <p class="lead">${canManage?"Les réponses du client s'enregistrent au fur et à mesure : tu les vois ici même avant qu'il clique sur « Envoyer ».":"Quelques questions pour bien comprendre votre activité et vos envies. Vos réponses s'enregistrent automatiquement : vous pouvez vous arrêter et reprendre quand vous voulez."}</p></div></div>`;
  if(sub)h+=canManage?`<div class="banner"><b>Questionnaire envoyé</b>Le ${esc(when(quiz.submittedAt))}${quiz.byName?" par "+esc(quiz.byName):""}.${quiz.updatedAt>quiz.submittedAt+1000?" Dernière modification le "+esc(when(quiz.updatedAt))+".":""}</div>`
    :`<div class="banner"><b>Merci !</b>Votre questionnaire a bien été envoyé le ${esc(when(quiz.submittedAt))}. Vous pouvez encore compléter vos réponses, puis cliquer sur « Envoyer les modifications ».</div>`;
  else if(canManage)h+=quiz.updatedAt?`<div class="banner rose"><b>En cours de remplissage</b>Dernière modification le ${esc(when(quiz.updatedAt))}${quiz.byName?" par "+esc(quiz.byName):""}. Pas encore envoyé.</div>`:`<div class="banner rose"><b>Pas encore commencé</b>Le client n'a pas encore répondu.</div>`;
  (quiz.sections||[]).forEach((s,i)=>{
    h+=`<section class="qsec">${s.title?`<h3><span class="manu">${i+1}.</span>${esc(s.title)}</h3>`:""}`
      +s.questions.map(q=>{const v=qVal(q.id);return `<div class="q${String(v).trim()?" done":""}"><label for="q-${q.id}">${esc(q.label)}</label><textarea id="q-${q.id}" data-q="${q.id}" rows="3">${esc(v)}</textarea></div>`;}).join("")+`</section>`;
  });
  if(canManage){
    const known=new Set(); (quiz.sections||[]).forEach(s=>s.questions.forEach(q=>known.add(q.id)));
    const old=Object.keys(quiz.answers||{}).filter(k=>!known.has(k));
    if(old.length)h+=`<div class="old"><h3>Réponses à d'anciennes questions</h3><dl>${old.map(k=>`<dt>${esc((quiz.labels||{})[k]||"Question supprimée")}</dt><dd>${esc(quiz.answers[k])}</dd>`).join("")}</dl></div>`;
  }
  h+=`<div class="qfoot"><div class="meter"><span class="track" role="progressbar" aria-label="Questions remplies" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" id="qTrack"><i style="width:${total?Math.round(done/total*100):0}%"></i></span><span id="qCount">${done} / ${total} réponses</span></div>
    <div class="row"><span class="meta" id="qSave"></span><button class="btn" id="qSend" type="button">${canManage?"Enregistrer":sub?"Envoyer les modifications":"Envoyer le questionnaire"}</button></div></div>`;
  el.innerHTML=h;
  el.querySelectorAll("textarea[data-q]").forEach(ta=>{
    grow(ta);
    ta.addEventListener("input",()=>{
      qDirty[ta.dataset.q]=ta.value; grow(ta); qProgress(); qSaveState("Enregistrement…");
      clearTimeout(qTimer); qTimer=setTimeout(()=>flushQuiz(false),1200);
    });
    ta.addEventListener("blur",()=>{if(Object.keys(qDirty).length){clearTimeout(qTimer);flushQuiz(false);}});
  });
  $("qSend").onclick=async()=>{
    clearTimeout(qTimer);
    if(canManage&&!Object.keys(qDirty).length){setStatus("Tout est déjà enregistré.");return;}
    const b=$("qSend"); b.disabled=true;
    const res=await flushQuiz(!canManage,false);
    b.disabled=false;
    if(res){
      renderQuiz(); badges();
      setStatus(canManage?"Réponses enregistrées.":"Merci ! Votre questionnaire a bien été envoyé.");
      if(!canManage)root.querySelector(".banner")?.scrollIntoView({behavior:reduceMotion()?"auto":"smooth",block:"center"});
    }
  };
}
function grow(ta){ta.style.height="auto";ta.style.height=Math.max(92,ta.scrollHeight+2)+"px";}
function qProgress(){
  if(!$("qTrack"))return;
  const {total,done}=qCount();
  $("qTrack").setAttribute("aria-valuenow",done); $("qTrack").firstElementChild.style.width=(total?Math.round(done/total*100):0)+"%";
  $("qCount").textContent=done+" / "+total+" réponses";
  $$(".q").forEach(q=>{const ta=q.querySelector("textarea");q.classList.toggle("done",!!(ta&&ta.value.trim()));});
}
function qSaveState(t,ok){const s=$("qSave");if(s){s.textContent=t;s.className="meta"+(ok?" saved":"");}}
function flushQuiz(submit,leaving){
  if(!quiz)return Promise.resolve(null);
  const answers=qDirty;
  if(!Object.keys(answers).length&&!submit)return Promise.resolve(null);
  qDirty={};
  const body={answers}; if(submit)body.submit=true;
  if(leaving){
    // Copie locale au cas où la page suivante se charge avant la fin de l'envoi.
    try{sessionStorage.setItem("fc-q-"+ID,JSON.stringify(answers));}catch(e){}
    api("feeds/"+ID+"/questionnaire",{body,keepalive:true}).catch(()=>{});
    return Promise.resolve(null);
  }
  Object.assign(qSending,answers);
  return write(()=>api("feeds/"+ID+"/questionnaire",{body})).then(res=>{
    Object.keys(answers).forEach(k=>{if(qSending[k]===answers[k])delete qSending[k];});
    if(res&&res.questionnaire){quiz=res.questionnaire; qSaveState("Enregistré ✓",true); badges();}
    else{qDirty={...answers,...qDirty}; qSaveState("Non enregistré : nouvel essai dans un instant."); clearTimeout(qTimer); qTimer=setTimeout(()=>flushQuiz(false),5000);}
    qProgress();
    return res;
  });
}

/* ---------- stratégie ---------- */
let stratKey="", delArmed=null;
function renderStrat(force){
  const el=$("strat"); if(!el)return;
  const key=JSON.stringify(docs.map(d=>[d.id,d.title]))+"|"+delArmed;
  if(!force&&key===stratKey)return;
  stratKey=key;
  const cur=docs[0], max=BOOT.maxUpload?sizeOf(BOOT.maxUpload):"";
  let h=`<div class="head"><div><p class="eyebrow">notre feuille de route</p><h2 class="h">${cur?esc(cur.title):"Stratégie"}</h2>${cur?`<p class="lead">Mise à jour le ${esc(dayLong(cur.at))}</p>`:""}</div>
    ${cur?`<div class="tools"><a class="btn" href="${esc(cur.url)}" target="_blank" rel="noopener">Ouvrir en grand</a><a class="btn ghost" href="${esc(cur.url)}" download>Télécharger</a></div>`:""}</div>`;
  if(canManage)h+=`<button class="drop" id="pdfDrop" type="button"><b>${cur?"Déposer une nouvelle version":"Déposer la stratégie"}</b><span>Un fichier PDF : glisse-le ici ou clique pour le choisir${max?" ("+max+" maximum)":""}. Le client le voit aussitôt.</span></button>`;
  if(cur)h+=`<iframe class="pdf" src="${esc(cur.url)}#view=FitH" title="${esc(cur.title)}" loading="lazy"></iframe>`;
  else if(canManage)h+=`<p class="hint">Conseil : exporte la stratégie en PDF depuis Canva (Partager → Télécharger → PDF standard) ou Google Docs (Fichier → Télécharger → PDF). Le client la lit directement ici, sur ordinateur comme sur téléphone.</p>`;
  else h+=`<div class="empty"><p class="manu">Bientôt ici.</p><p>Votre stratégie sera déposée ici dès qu'elle sera prête. Vous pourrez la lire en ligne et la télécharger.</p></div>`;
  const list=canManage?docs:docs.slice(1);
  if(list.length)h+=`<div class="doclist"><h3>${canManage?"Documents déposés":"Versions précédentes"}</h3><ul style="list-style:none;margin:0;padding:0">${list.map(d=>`<li>
    <span class="tt">${canManage?`<input type="text" value="${esc(d.title)}" data-ren="${d.id}" aria-label="Titre du document">`:`<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.title)}</a>`}</span>
    <span class="meta">${esc(dayLong(d.at))}${d.size?" · "+sizeOf(d.size):""}</span>
    <a class="linkbtn" href="${esc(d.url)}" target="_blank" rel="noopener">Ouvrir</a>
    ${canManage?`<button class="linkbtn" type="button" data-del="${d.id}">${delArmed===d.id?"Confirmer la suppression":"Supprimer"}</button>`:""}</li>`).join("")}</ul></div>`;
  el.innerHTML=h;
  const drop=$("pdfDrop");
  if(drop){
    drop.onclick=()=>$("pdfPicker").click();
    drop.addEventListener("dragover",e=>{if(hasFiles(e)){e.preventDefault();drop.classList.add("over");}});
    drop.addEventListener("dragleave",()=>drop.classList.remove("over"));
    drop.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("over");const f=e.dataTransfer.files[0];if(f)uploadPdf(f);});
  }
  el.querySelectorAll("[data-ren]").forEach(inp=>{
    inp.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();inp.blur();}});
    inp.addEventListener("change",async()=>{
      const v=inp.value.trim(); if(!v)return;
      const res=await write(()=>api("feeds/"+ID+"/docs/"+inp.dataset.ren,{body:{title:v}}));
      if(res&&res.docs){docs=res.docs;renderStrat(true);setStatus("Titre enregistré.");}
    });
  });
  el.querySelectorAll("[data-del]").forEach(b=>b.addEventListener("click",async()=>{
    const id=+b.dataset.del;
    if(delArmed!==id){delArmed=id;renderStrat(true);return;}
    delArmed=null;
    const res=await write(()=>api("feeds/"+ID+"/docs/"+id,{body:{delete:true}}));
    if(res&&res.docs){docs=res.docs;setStatus("Document supprimé.");}
    renderStrat(true);
  }));
}
async function uploadPdf(file){
  if(!/pdf$/i.test(file.type)&&!/\.pdf$/i.test(file.name)){setStatus("Choisis un fichier PDF.",true);return;}
  if(BOOT.maxUpload&&file.size>BOOT.maxUpload){setStatus("Ce PDF fait "+sizeOf(file.size)+" : ton hébergement accepte "+sizeOf(BOOT.maxUpload)+" au maximum. Exporte-le en qualité « écran » pour l'alléger.",true);return;}
  setStatus("Envoi du PDF…");
  const drop=$("pdfDrop"); if(drop)drop.disabled=true;
  const form=new FormData(); form.append("file",file,file.name); form.append("title",file.name.replace(/\.pdf$/i,"").replace(/[-_]+/g," ").trim());
  const res=await write(()=>api("feeds/"+ID+"/docs",{form}));
  if(drop)drop.disabled=false;
  if(res&&res.docs){docs=res.docs;renderStrat(true);setStatus("Stratégie en ligne ✓ Le client la voit dès maintenant.");}
}
$("pdfPicker").addEventListener("change",e=>{const f=e.target.files[0];e.target.value="";if(f)uploadPdf(f);});

/* ---------- statistiques ---------- */
const M=BOOT.metrics||{}, MK=Object.keys(M);
const nf=new Intl.NumberFormat("fr-FR",{maximumFractionDigits:1});
const nfc=new Intl.NumberFormat("fr-FR",{notation:"compact",maximumFractionDigits:1});
// Espace insécable classique plutôt que l'espace fine (absente de certaines polices).
const fr=s=>s.replace(/\u202f/g,"\u00a0");
const num=v=>fr(Math.abs(v)>=100000?nfc.format(v):nf.format(v));
const axisNum=v=>fr(Math.abs(v)>=10000?nfc.format(v):nf.format(v));
const full=v=>fr(nf.format(v));
const hasStat=(k,m)=>!!stats[k]&&typeof stats[k][m]==="number";
let statMetric=null, statTable=false, panelOpen=null, statMonth=null;
function renderStats(){
  const el=$("stats"); if(!el)return;
  const keys=Object.keys(stats).sort();
  const withData=keys.filter(k=>MK.some(m=>hasStat(k,m)));
  const last=withData[withData.length-1], prev=withData[withData.length-2];
  const present=MK.filter(m=>withData.some(k=>hasStat(k,m)));
  if(!statMetric||!present.includes(statMetric))statMetric=present.includes("followers")?"followers":present[0]||null;
  if(panelOpen===null)panelOpen=canManage&&!withData.length;
  let h=`<div class="head"><div><p class="eyebrow">vos résultats</p><h2 class="h">Vos <em>statistiques</em></h2>${last?`<p class="lead">Vos chiffres Instagram de ${esc(monthName(last).toLowerCase())}${prev?", comparés à "+esc(monthName(prev).toLowerCase()):""}.</p>`:""}</div></div>`;
  if(canManage)h+=statsForm();
  if(!last){
    h+=canManage?'<p class="hint">Saisis les chiffres d\'un mois ci-dessus : ils apparaîtront ici, avec leur évolution, côté client.</p>'
      :'<div class="empty"><p class="manu">Bientôt ici.</p><p>Vos statistiques mensuelles apparaîtront ici : abonnés, comptes touchés, interactions… avec leur évolution mois après mois.</p></div>';
    el.innerHTML=h; wireStatsForm(); return;
  }
  h+='<div class="kpis">'+MK.filter(m=>hasStat(last,m)).map(m=>{
    const v=stats[last][m], p=prev&&hasStat(prev,m)?stats[prev][m]:null;
    let d='<span class="d">Premier mois</span>';
    if(p!==null){
      if(p===0)d=`<span class="d${v>0?" up":""}">${v>0?"▲ ":""}vs 0 en ${esc(MONTHS_FULL[+prev.slice(5)-1])}</span>`;
      else{const pct=(v-p)/p*100, r=Math.round(pct);
        d=Math.abs(pct)<0.5?`<span class="d">= stable vs ${esc(MONTHS_FULL[+prev.slice(5)-1])}</span>`
          :`<span class="d ${pct>0?"up":"down"}">${pct>0?"▲ +":"▼ −"}${Math.abs(r)||"<1"} % vs ${esc(MONTHS_FULL[+prev.slice(5)-1])}</span>`;}
    }
    return `<div class="kpi"><span class="v">${esc(num(v))}</span><span class="l">${esc(M[m].toLowerCase())}</span>${d}${spark(withData.filter(k=>hasStat(k,m)).slice(-12).map(k=>stats[k][m]))}</div>`;
  }).join("")+'</div>';
  if(stats[last].note)h+=`<div class="note"><p class="eyebrow" style="margin:0">le mot de l'agence</p><p>${esc(stats[last].note)}</p></div>`;
  h+=`<div class="chartcard"><div class="mseg" role="group" aria-label="Indicateur affiché">${present.map(m=>`<button type="button" data-m="${m}" aria-pressed="${m===statMetric}">${esc(M[m])}</button>`).join("")}</div>
    <h3 id="chartTitle"></h3><p class="sub" id="chartSub"></p><div class="chart" id="chart" tabindex="0"></div>
    <div class="row" style="margin-top:8px"><button class="linkbtn" id="tblBtn" type="button" aria-expanded="${statTable}">${statTable?"Masquer le tableau":"Voir le tableau des chiffres"}</button></div>
    ${statTable?statsTable(withData,present):""}</div>`;
  el.innerHTML=h;
  el.querySelectorAll(".mseg [data-m]").forEach(b=>b.onclick=()=>{statMetric=b.dataset.m;el.querySelectorAll(".mseg [data-m]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));drawChart();});
  $("tblBtn").onclick=()=>{statTable=!statTable;renderStats();};
  wireStatsForm(); drawChart();
}
function spark(vals){
  if(vals.length<2)return"";
  const lo=Math.min(...vals), hi=Math.max(...vals), W=200, H=30, x=i=>2+i*(W-8)/(vals.length-1), y=v=>hi===lo?H/2:H-4-(v-lo)/(hi-lo)*(H-8);
  const d=vals.map((v,i)=>(i?"L":"M")+x(i).toFixed(1)+" "+y(v).toFixed(1)).join(" ");
  const lx=x(vals.length-1), ly=y(vals[vals.length-1]);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMid meet" aria-hidden="true"><path d="${d}" style="fill:none;stroke:var(--spark);stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round"/><circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3.5" style="fill:var(--chart);stroke:var(--bg);stroke-width:2"/></svg>`;
}
function statsTable(keys,present){
  return `<div class="tablewrap"><table class="data"><thead><tr><th>Mois</th>${present.map(m=>`<th class="num">${esc(M[m])}</th>`).join("")}</tr></thead><tbody>${[...keys].reverse().map(k=>`<tr><td>${esc(monthName(k))}</td>${present.map(m=>`<td class="num">${hasStat(k,m)?esc(full(stats[k][m])):"—"}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function niceTicks(lo,hi,n){
  if(hi<=lo){hi=lo+1;}
  const raw=(hi-lo)/n, p=Math.pow(10,Math.floor(Math.log10(raw))), f=raw/p;
  const step=(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p;
  const a=Math.floor(lo/step)*step, b=Math.ceil(hi/step)*step, out=[];
  for(let v=a;v<=b+step/2;v+=step)out.push(+v.toFixed(10));
  return out;
}
function drawChart(){
  const box=$("chart"); if(!box||!statMetric)return;
  const m=statMetric, keys=Object.keys(stats).sort().filter(k=>hasStat(k,m));
  const pts=keys.map(k=>{const [y,mm]=k.split("-").map(Number);return {k,v:stats[k][m],i:y*12+mm-1};});
  $("chartTitle").textContent=M[m];
  $("chartSub").textContent=pts.length>1?"Évolution mois par mois, de "+monthName(pts[0].k).toLowerCase()+" à "+monthName(pts[pts.length-1].k).toLowerCase()+".":"La courbe apparaîtra dès le deuxième mois.";
  if(pts.length<2){box.innerHTML="";box.removeAttribute("aria-label");return;}
  const W=Math.max(300,box.clientWidth||640), H=W<520?220:260, L=54, R=74, T=16, B=30;
  const vals=pts.map(p=>p.v), vmin=Math.min(...vals), vmax=Math.max(...vals);
  const zero=vmin>=0&&(vmax-vmin)>vmax*0.5;
  let lo=zero?0:vmin-(vmax-vmin||Math.abs(vmax)||1)*0.15; if(vmin>=0&&lo<0)lo=0;
  const ticks=niceTicks(lo,vmax,4), y0=ticks[0], y1=ticks[ticks.length-1];
  const i0=pts[0].i, i1=pts[pts.length-1].i;
  const X=i=>L+(i-i0)/(i1-i0||1)*(W-L-R), Y=v=>T+(1-(v-y0)/(y1-y0||1))*(H-T-B);
  const line=pts.map((p,j)=>(j?"L":"M")+X(p.i).toFixed(1)+" "+Y(p.v).toFixed(1)).join(" ");
  const area=y0===0?line+` L${X(i1).toFixed(1)} ${Y(0).toFixed(1)} L${X(i0).toFixed(1)} ${Y(0).toFixed(1)} Z`:"";
  const every=pts.length>8&&W<560?2:1;
  const xl=pts.map((p,j)=>{
    if(j%every&&j!==pts.length-1)return"";
    const mm=p.i%12, yy=Math.floor(p.i/12), lab=MONTHS[mm]+(mm===0||j===0?" "+String(yy).slice(2):"");
    return `<text x="${X(p.i).toFixed(1)}" y="${H-8}" text-anchor="middle">${esc(lab)}</text>`;
  }).join("");
  const grid=ticks.map(t=>`<line x1="${L}" x2="${W-R}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" style="stroke:var(--gridline);stroke-width:1" shape-rendering="crispEdges"/><text x="${L-8}" y="${Y(t).toFixed(1)}" text-anchor="end" dominant-baseline="middle">${esc(axisNum(t))}</text>`).join("");
  const lp=pts[pts.length-1];
  box.setAttribute("aria-label",M[m]+" : "+pts.map(p=>monthName(p.k)+" "+full(p.v)).join(", ")+". Flèches gauche et droite pour parcourir les mois.");
  box.innerHTML=`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${grid}${xl}
    ${area?`<path d="${area}" style="fill:var(--chart);opacity:.1"/>`:""}
    <path d="${line}" style="fill:none;stroke:var(--chart);stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>
    <circle cx="${X(lp.i).toFixed(1)}" cy="${Y(lp.v).toFixed(1)}" r="4" style="fill:var(--chart);stroke:var(--surface);stroke-width:2"/>
    <text class="end" x="${(X(lp.i)+10).toFixed(1)}" y="${Y(lp.v).toFixed(1)}" dominant-baseline="middle">${esc(num(lp.v))}</text>
    <line id="xh" y1="${T}" y2="${H-B}" style="stroke:var(--xhair);stroke-width:1;display:none"/>
    <circle id="xd" r="5" style="fill:var(--chart);stroke:var(--surface);stroke-width:2;display:none"/>
    <rect id="hit" x="${L-12}" y="0" width="${W-L-R+24}" height="${H}" style="fill:transparent"/></svg><div class="tip" id="tip" hidden></div>`;
  let sel=-1;
  const showAt=j=>{
    sel=j; const p=pts[j], x=X(p.i), y=Y(p.v), xh=$("xh"), xd=$("xd"), tip=$("tip");
    xh.setAttribute("x1",x);xh.setAttribute("x2",x);xh.style.display="";
    xd.setAttribute("cx",x);xd.setAttribute("cy",y);xd.style.display="";
    tip.replaceChildren();
    const b=document.createElement("b"); b.textContent=full(p.v);
    const k=document.createElement("span"); k.className="k"; k.textContent=M[m];
    const mo=document.createElement("span"); mo.textContent=monthName(p.k);
    tip.append(b,k,mo); tip.hidden=false;
    const sc=box.clientWidth/W, tw=tip.offsetWidth, px=x*sc;
    tip.style.left=(px+14+tw>box.clientWidth?px-14-tw:px+14)+"px";
    tip.style.top=Math.max(0,y*sc-tip.offsetHeight/2)+"px";
  };
  const hide=()=>{sel=-1;$("xh").style.display="none";$("xd").style.display="none";$("tip").hidden=true;};
  const nearest=cx=>{let best=0,bd=Infinity;pts.forEach((p,j)=>{const d=Math.abs(X(p.i)-cx);if(d<bd){bd=d;best=j;}});return best;};
  const hit=$("hit");
  hit.addEventListener("pointermove",e=>{const r=box.querySelector("svg").getBoundingClientRect();showAt(nearest((e.clientX-r.left)/r.width*W));});
  hit.addEventListener("pointerleave",hide);
  box.onkeydown=e=>{
    if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();showAt(Math.max(0,Math.min(pts.length-1,(sel<0?pts.length-1:sel+(e.key==="ArrowRight"?1:-1)))));}
    else if(e.key==="Escape")hide();
  };
  box.onfocus=()=>showAt(pts.length-1);
  box.onblur=hide;
}
let resizeT=null;
window.addEventListener("resize",()=>{clearTimeout(resizeT);resizeT=setTimeout(()=>{if(current==="stats")drawChart();},150);});
function statsForm(){
  if(!statMonth)statMonth=addMonths(thisMonth,-1);
  const cur=stats[statMonth]||{};
  return `<details class="panel" id="statPanel"${panelOpen?" open":""}><summary>Saisir les chiffres d'un mois</summary><div class="in">
    <div class="row"><div class="field" style="flex:0 0 200px"><label for="sMonth">Mois</label><input id="sMonth" type="month" value="${statMonth}"></div>
      <p class="hint" style="flex:1 1 260px">Relève les chiffres dans Instagram (Tableau de bord professionnel → Statistiques) ou Meta Business Suite, sur le mois complet.</p></div>
    <div class="mgrid">${MK.map(m=>`<div class="field"><label for="s-${m}">${esc(M[m])}</label><input id="s-${m}" data-metric="${m}" type="text" inputmode="decimal" placeholder="—" value="${typeof cur[m]==="number"?esc(String(cur[m]).replace(".",",")):""}"></div>`).join("")}</div>
    <div class="field"><label for="sNote">Le mot de l'agence (visible par le client)</label><textarea id="sNote" placeholder="Ce qu'on retient du mois : le post qui a le mieux marché, ce qu'on ajuste le mois prochain…">${esc(cur.note||"")}</textarea></div>
    <div class="row"><button class="btn" id="sSave" type="button">Enregistrer le mois</button>${stats[statMonth]?'<button class="btn danger sm" id="sDel" type="button">Supprimer ce mois</button>':""}<span class="meta" id="sMeta"></span></div>
  </div></details>`;
}
function wireStatsForm(){
  const p=$("statPanel"); if(!p)return;
  p.addEventListener("toggle",()=>{panelOpen=p.open;});
  $("sMonth").addEventListener("change",e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){statMonth=e.target.value;renderStats();$("sMonth")?.focus();}});
  $("sSave").onclick=async()=>{
    const values={}; let bad=false;
    $$("#statPanel [data-metric]").forEach(i=>{
      const v=i.value.replace(/[\s  ]/g,"").replace(",",".");
      if(v==="")return; if(!/^-?\d+(\.\d+)?$/.test(v)){bad=true;i.style.borderColor="var(--err)";return;}
      i.style.borderColor=""; values[i.dataset.metric]=v;
    });
    if(bad){$("sMeta").textContent="Un chiffre n'est pas lisible : utilise seulement des nombres (ex. 1 250 ou 3,5).";return;}
    $("sSave").disabled=true;
    const res=await write(()=>api("feeds/"+ID+"/stats",{body:{month:statMonth,values,note:$("sNote").value}}));
    if(res&&res.stats){stats=obj(res.stats);renderStats();setStatus(monthName(statMonth)+" enregistré.");}
    else if($("sSave"))$("sSave").disabled=false;
  };
  const del=$("sDel");
  if(del)del.onclick=async()=>{
    if(del.dataset.armed!=="1"){del.dataset.armed="1";del.textContent="Confirmer la suppression";return;}
    const res=await write(()=>api("feeds/"+ID+"/stats",{body:{month:statMonth,delete:true}}));
    if(res&&res.stats){stats=obj(res.stats);renderStats();setStatus(monthName(statMonth)+" supprimé.");}
  };
}

/* ---------- import Excel / CSV ---------- */
const norm=s=>String(s??"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/\s+/g," ").trim();
async function readZip(buf){
  const u8=new Uint8Array(buf), dv=new DataView(buf), dec=new TextDecoder();
  let eocd=-1;
  for(let i=u8.length-22;i>=Math.max(0,u8.length-65557);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  if(eocd<0)throw new Error("notzip");
  const n=dv.getUint16(eocd+10,true); let p=dv.getUint32(eocd+16,true);
  const files={};
  for(let k=0;k<n&&p+46<=u8.length;k++){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const method=dv.getUint16(p+10,true), csize=dv.getUint32(p+20,true), nl=dv.getUint16(p+28,true), el=dv.getUint16(p+30,true), cl=dv.getUint16(p+32,true), off=dv.getUint32(p+42,true);
    files[dec.decode(u8.subarray(p+46,p+46+nl))]={method,csize,off};
    p+=46+nl+el+cl;
  }
  return async name=>{
    const f=files[name]; if(!f)return null;
    const start=f.off+30+dv.getUint16(f.off+26,true)+dv.getUint16(f.off+28,true), data=u8.subarray(start,start+f.csize);
    if(f.method===0)return dec.decode(data);
    if(f.method!==8)throw new Error("notzip");
    if(typeof DecompressionStream==="undefined")throw new Error("nodecomp");
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  };
}
const colIndex=ref=>{const m=/^([A-Z]+)/.exec(ref||"");if(!m)return -1;let n=0;for(const c of m[1])n=n*26+c.charCodeAt(0)-64;return n-1;};
async function parseXlsx(buf){
  const read=await readZip(buf), P=new DOMParser(), X=s=>P.parseFromString(s||"<x/>","application/xml");
  const wbx=await read("xl/workbook.xml"); if(!wbx)throw new Error("notxlsx");
  const wb=X(wbx), sheet=wb.getElementsByTagNameNS("*","sheet")[0]; if(!sheet)throw new Error("notxlsx");
  const pr=wb.getElementsByTagNameNS("*","workbookPr")[0], d1904=!!pr&&/^(1|true)$/.test(pr.getAttribute("date1904")||"");
  const rid=sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id")||sheet.getAttribute("r:id");
  let target="worksheets/sheet1.xml";
  const rels=await read("xl/_rels/workbook.xml.rels");
  if(rels)for(const r of X(rels).getElementsByTagNameNS("*","Relationship"))if(r.getAttribute("Id")===rid)target=r.getAttribute("Target")||target;
  const path=target.startsWith("/")?target.slice(1):"xl/"+target.replace(/^\.\//,"");
  const shared=[], ss=await read("xl/sharedStrings.xml");
  if(ss)for(const si of X(ss).getElementsByTagNameNS("*","si")){let t="";for(const n of si.getElementsByTagNameNS("*","t"))if(n.parentNode.localName!=="rPh")t+=n.textContent;shared.push(t);}
  const sh=X(await read(path)), rows=[];
  for(const row of sh.getElementsByTagNameNS("*","row")){
    const r=[];
    for(const c of row.getElementsByTagNameNS("*","c")){
      let col=colIndex(c.getAttribute("r")); if(col<0)col=r.length;
      const t=c.getAttribute("t"), v=c.getElementsByTagNameNS("*","v")[0];
      let val=null;
      if(t==="s")val=v?(shared[+v.textContent]??""):"";
      else if(t==="inlineStr")val=[...c.getElementsByTagNameNS("*","t")].map(n=>n.textContent).join("");
      else if(t==="str"||t==="e")val=v?v.textContent:"";
      else if(t==="b")val=!!v&&v.textContent==="1";
      else if(v){const x=parseFloat(v.textContent);val=isNaN(x)?v.textContent:x;}
      r[col]=val;
    }
    rows[(parseInt(row.getAttribute("r"),10)||rows.length+1)-1]=r;
  }
  return {rows:Array.from(rows,r=>r||[]),d1904};
}
function parseCsv(text){
  text=text.replace(/^﻿/,"");
  const first=text.split(/\r?\n/,1)[0]||"", cnt=ch=>first.split(ch).length-1;
  const d=[";","\t",","].sort((a,b)=>cnt(b)-cnt(a))[0];
  const rows=[]; let row=[], f="", q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++;}else q=false;}else f+=c;}
    else if(c==='"')q=true;
    else if(c===d){row.push(f);f="";}
    else if(c==="\n"||c==="\r"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(f);rows.push(row);row=[];f="";}
    else f+=c;
  }
  if(f!==""||row.length){row.push(f);rows.push(row);}
  return rows;
}
const MONTH_WORDS=[["janv",1],["jan",1],["fevr",2],["fev",2],["feb",2],["mars",3],["mar",3],["avr",4],["apr",4],["mai",5],["may",5],["juin",6],["jun",6],["juil",7],["jul",7],["aout",8],["aug",8],["sept",9],["sep",9],["oct",10],["nov",11],["dec",12]];
function mkDate(y,m,d){
  if(!(m>=1&&m<=12&&d>=1&&d<=31))return null;
  if(y==null){ // année absente : la plus proche à venir
    y=now.getFullYear();
    if(new Date(y,m-1,d)<new Date(now.getFullYear(),now.getMonth(),now.getDate()-60))y++;
  }else if(y<100)y+=2000;
  const dt=new Date(y,m-1,d);
  return dt.getMonth()===m-1?isoOf(dt):null;
}
function parseDate(v,d1904){
  if(typeof v==="number"){
    if(v>20000&&v<80000){const dt=new Date(Date.UTC(1899,11,30)+Math.round((v+(d1904?1462:0))*86400000));return dt.getUTCFullYear()+"-"+pad(dt.getUTCMonth()+1)+"-"+pad(dt.getUTCDate());}
    return null;
  }
  const s=norm(v); if(!s)return null;
  let m;
  if((m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)))return mkDate(+m[1],+m[2],+m[3]);
  if((m=/^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?\b/.exec(s)))return mkDate(m[3]?+m[3]:null,+m[2],+m[1]);
  if((m=/(\d{1,2})(?:er)?\s+([a-z]+)\.?(?:\s+(\d{4}))?/.exec(s))){const w=MONTH_WORDS.find(([k])=>m[2].startsWith(k));if(w)return mkDate(m[3]?+m[3]:null,w[1],+m[1]);}
  return null;
}
function mapFormat(v){const n=norm(v);if(!n)return null;if(/stor/.test(n))return"story";if(/car+ou?s+el|carousel|slide/.test(n))return"carousel";if(/reel|video|tiktok/.test(n))return"reel";if(/simple|single|image|photo|post|statique|visuel/.test(n))return"single";return null;}
const isYes=v=>v===true||v===1||/^(oui|yes|x|1|vrai|true|client)/.test(norm(v));
const RX={date:/date|^jour|^quand/,client:/gere|client/,folder:/lien|url|drive|dossier|link/,format:/format|type/,caption:/legende|caption|wording/,subject:/titre|sujet|theme|post|publication|contenu|idee|accroche|description|texte/};
function findColumns(rows){
  for(let i=0;i<Math.min(rows.length,15);i++){
    const map={};
    (rows[i]||[]).forEach((c,j)=>{
      if(typeof c!=="string")return; const n=norm(c); if(!n)return;
      for(const k of ["date","client","folder","format","caption","subject"])if(map[k]==null&&RX[k].test(n)){map[k]=j;break;}
    });
    if(map.date!=null&&map.subject!=null)return {start:i+1,map};
  }
  // Pas d'en-tête reconnu : la colonne la plus remplie de dates, puis la colonne de texte la plus fournie.
  const sample=rows.slice(0,40), width=Math.max(0,...sample.map(r=>r.length));
  let best=-1,bc=0;
  for(let j=0;j<width;j++){const c=sample.filter(r=>parseDate(r[j])).length;if(c>bc){bc=c;best=j;}}
  if(best<0)return null;
  let sub=-1,sc=0;
  for(let j=0;j<width;j++){if(j===best)continue;const c=sample.reduce((a,r)=>a+(typeof r[j]==="string"&&r[j].trim().length>2&&!parseDate(r[j])?r[j].length:0),0);if(c>sc){sc=c;sub=j;}}
  return sub<0?null:{start:0,map:{date:best,subject:sub}};
}
let impRows=[];
// « 3 posts », « 1 post et 2 stories »
const impCount=(p,s)=>[p||!s?p+" post"+(p>1?"s":""):"",s?s+" stor"+(s>1?"ies":"y"):""].filter(Boolean).join(" et ");
async function importFile(file){
  let parsed;
  try{
    const buf=await file.arrayBuffer();
    if(/\.(csv|txt)$/i.test(file.name)||/text\/csv/.test(file.type)){
      let text; try{text=new TextDecoder("utf-8",{fatal:true}).decode(buf);}catch(e){text=new TextDecoder("windows-1252").decode(buf);}
      parsed={rows:parseCsv(text),d1904:false};
    }else parsed=await parseXlsx(buf);
  }catch(e){
    setStatus(e&&e.message==="nodecomp"?"Ce navigateur ne sait pas lire les fichiers Excel : mets-le à jour, ou enregistre le fichier en CSV (Fichier → Enregistrer sous → CSV).":"Ce fichier n'a pas pu être lu. Utilise un classeur Excel .xlsx (Fichier → Enregistrer sous → Classeur Excel) ou un CSV.",true);
    return;
  }
  const cols=findColumns(parsed.rows);
  const keyOf=(kind,date,subject)=>(kind==="story"?"story|":"")+date+"|"+norm(subject);
  const existing=new Set(tiles.map(t=>keyOf(t.kind,t.date,t.subject)));
  const seenKeys=new Set(), bad=[];
  impRows=[];
  if(cols){
    const {map,start}=cols;
    parsed.rows.slice(start).forEach((r,k)=>{
      if(!r.some(c=>c!==null&&c!==undefined&&String(c).trim()!==""))return;
      const date=parseDate(r[map.date],parsed.d1904), subject=String(r[map.subject]??"").trim().replace(/\s+/g," ");
      if(!date||!subject){bad.push(start+k+1);return;}
      const fm=map.format!=null?mapFormat(r[map.format]):null, kind=fm==="story"&&storiesOn?"story":map.client!=null&&isYes(r[map.client])?"client":"feed";
      const key=keyOf(kind,date,subject), dup=existing.has(key)||seenKeys.has(key); seenKeys.add(key);
      const folder=map.folder!=null?String(r[map.folder]??"").trim():"";
      const caption=map.caption!=null&&kind!=="story"?String(r[map.caption]??"").replace(/\r\n?/g,"\n").trim().slice(0,2200):"";
      impRows.push({date,subject,format:fm==="story"?null:fm,folder:/^https?:\/\//i.test(folder)?folder:"",kind,dup,caption});
    });
  }
  impRows.sort((a,b)=>a.date.localeCompare(b.date));
  const fresh=impRows.filter(r=>!r.dup), ms=[...new Set(fresh.map(r=>r.date.slice(0,7)))].sort();
  let h=`<h2 id="impTitle">Importer des posts</h2>`;
  if(!cols||!impRows.length){
    h+=`<p>Aucun post trouvé dans « ${esc(file.name)} ». Le fichier doit avoir une colonne <b>Date</b> et une colonne <b>Titre du post</b>.</p><p><a class="linkbtn" href="${esc(BOOT.template)}" download>Télécharger le modèle Excel</a></p><div class="row"><button class="btn ghost" type="button" id="impCancel">Fermer</button></div>`;
  }else{
    h+=`<p class="lead" style="margin:0">« ${esc(file.name)} » : <b>${impCount(fresh.filter(r=>r.kind!=="story").length,fresh.filter(r=>r.kind==="story").length)}</b> à ajouter${ms.length?" sur "+ms.map(m=>esc(monthName(m).toLowerCase())).join(", "):""}.</p>`;
    const dups=impRows.length-fresh.length;
    if(dups)h+=`<p class="meta" style="margin:0">${dups} doublon${dups>1?"s":""} ignoré${dups>1?"s":""}, barré${dups>1?"s":""} ci-dessous : même date et même titre qu'un post déjà dans l'espace ou qu'une autre ligne du fichier.</p>`;
    if(bad.length)h+=`<p class="warn">${bad.length} ligne${bad.length>1?"s":""} ignorée${bad.length>1?"s":""} : date ou titre manquant ou illisible (ligne${bad.length>1?"s":""} ${bad.slice(0,8).join(", ")}${bad.length>8?"…":""}).</p>`;
    h+=`<div class="tbl"><table class="data"><thead><tr><th>Date</th><th>Titre du post</th><th>Format</th><th>Lien</th><th>Légende</th><th>Client</th></tr></thead><tbody>${impRows.slice(0,300).map(r=>`<tr${r.dup?' class="dup"':""}><td>${esc(label(r.date))}</td><td>${esc(r.subject)}</td><td>${r.kind==="story"?"Story":esc(FMT[r.format]||"")}</td><td>${r.folder?"✓":""}</td><td>${r.caption?"✓":""}</td><td>${r.kind==="client"?"oui":""}</td></tr>`).join("")}</tbody></table></div>
      ${impRows.length>300?`<p class="meta" style="margin:0">… et ${impRows.length-300} autres lignes.</p>`:""}
      <div class="row">${fresh.length?`<button class="btn" type="button" id="impGo">Importer ${impCount(fresh.filter(r=>r.kind!=="story").length,fresh.filter(r=>r.kind==="story").length)}</button><button class="btn ghost" type="button" id="impCancel">Annuler</button>`:`<span>Tous les posts de ce fichier sont déjà dans l'espace.</span><button class="btn ghost" type="button" id="impCancel">Fermer</button>`}<span class="meta" id="impMsg"></span></div>`;
  }
  $("imp").innerHTML=h;
  $("impCancel").onclick=()=>$("impDlg").close();
  const go=$("impGo"); if(go)go.onclick=()=>runImport(fresh);
  if(!$("impDlg").open)$("impDlg").showModal();
}
async function runImport(rows){
  const go=$("impGo"); go.disabled=true; $("impCancel").disabled=true;
  let cstories=0, created=0, dupes=0, skipped=0, firstMonth=null;
  for(let i=0;i<rows.length;i+=200){
    $("impMsg").textContent="Import en cours… "+Math.min(i+200,rows.length)+" / "+rows.length;
    const chunk=rows.slice(i,i+200).map(({date,subject,format,folder,kind,caption})=>({date,subject,format,folder,kind,caption}));
    const res=await write(()=>api("feeds/"+ID+"/tiles/bulk",{body:{rows:chunk}}));
    if(!res)break;
    (res.tiles||[]).forEach(t=>{putTile(t);if(isStory(t))cstories++;}); created+=res.created||0; dupes+=res.duplicates||0; skipped+=res.skipped||0;
  }
  $("impDlg").close();
  if(created){
    const pm=rows.filter(r=>r.kind!=="story").map(r=>r.date.slice(0,7)).sort().reverse(), sm=rows.filter(r=>r.kind==="story").map(r=>r.date.slice(0,7)).sort();
    if(pm.length){firstMonth=pm[0];month=firstMonth;store.set(MKEY,month);}
    if(sm.length){smonth=sm[0];store.set(SMKEY,smonth);}
    calMonth=null;
    rerender();
    setStatus(impCount(created-cstories,cstories)+" importé"+(created>1?"s":"")+(dupes?", "+dupes+" déjà présent"+(dupes>1?"s":""):"")+(skipped?", "+skipped+" ligne"+(skipped>1?"s":"")+" ignorée"+(skipped>1?"s":""):"")+".");
  }else if(dupes)setStatus("Tous ces posts étaient déjà dans l'espace.");
}
$("xlsPicker").addEventListener("change",e=>{const f=e.target.files[0];e.target.value="";if(f)importFile(f);});
$("impClose").onclick=()=>$("impDlg").close();
$("impDlg").addEventListener("click",e=>{if(e.target===$("impDlg")&&!($("impGo")&&$("impGo").disabled))$("impDlg").close();});

/* ---------- démarrage ---------- */
if(quiz){
  let saved=null; try{saved=JSON.parse(sessionStorage.getItem("fc-q-"+ID)||"null");sessionStorage.removeItem("fc-q-"+ID);}catch(e){}
  if(saved&&typeof saved==="object"){
    Object.keys(saved).forEach(k=>{if(typeof saved[k]==="string"&&(quiz.answers||{})[k]!==saved[k])qDirty[k]=saved[k];});
    if(Object.keys(qDirty).length)qTimer=setTimeout(()=>flushQuiz(false),1500);
  }
}
renderTop(); applySettings(); wireFeed(); wireStories(); badges();
show(initialTab(),false);
})();
