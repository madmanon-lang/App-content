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
  carousel:'<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-label="Carrousel"><path d="M7 3h11a3 3 0 0 1 3 3v11h-2V6a1 1 0 0 0-1-1H7z"/><rect x="3" y="7" width="14" height="14" rx="2.5"/></svg>'
};
SVG.clock='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg>';
SVG.bubble='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>';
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
// Réseaux connectés à la marque (Instagram, Facebook…) ; sans relevé : Instagram seul, comme avant.
const MC_NETS=!MC||!MC.blog?[]:Array.isArray(MC.nets)?MC.nets:[{k:"instagram",label:"Instagram",story:true,max:20,mix:true,chars:2200}];
const NET_NAMES={instagram:"Instagram",facebook:"Facebook",tiktok:"TikTok",linkedin:"LinkedIn",threads:"Threads",bluesky:"Bluesky",twitter:"X"};
const andList=a=>a.length<2?(a[0]||""):a.slice(0,-1).join(", ")+" et "+a[a.length-1];
const netsLabel=ks=>andList((ks||[]).map(k=>NET_NAMES[k]||k));
const mcNetsFor=t=>MC_NETS.filter(n=>!isStory(t)||n.story);
const mcReady=()=>!!(MC&&MC.blog&&MC_NETS.length);
// Ce qui empêche d'envoyer ce post sur un réseau ("" : rien), comme le vérifie le serveur.
function netMisfit(n,t){
  if(isStory(t))return n.story?"":"pas de story";
  const sl=slidesOf(t), c=sl.length, v=sl.filter(x=>x.type==="video").length, len=[...String(t.caption||"")].length;
  if(n.max&&c>n.max)return n.max+" visuels au plus";
  if(!n.mix&&v&&c>1)return "une vidéo seule, ou des images seulement";
  if(n.chars&&len>n.chars)return n.chars+" caractères au plus dans la légende";
  return "";
}
// Réseaux cochés : le choix en cours dans la fiche, sinon ceux de la programmation, sinon ceux de l'espace.
let mcPick={}, mcAllPick=null;
function mcPickOf(t){
  const ok=mcNetsFor(t).filter(n=>!netMisfit(n,t)).map(n=>n.k);
  const p=mcPick[t.id]||(t.sched&&t.sched.nets)||(MC&&MC.pick&&MC.pick[isStory(t)?"story":"post"])||[];
  return p.filter(k=>ok.includes(k));
}
// Les cases à cocher des réseaux (rien à choisir quand la marque n'en a qu'un).
function mcNetsHtml(t){
  const list=mcNetsFor(t); if(list.length<2)return"";
  const pick=mcPickOf(t), why=list.map(n=>netMisfit(n,t));
  const notes=list.map((n,i)=>why[i]?n.label+" : "+why[i]+".":"").filter(Boolean);
  if(!isStory(t)&&MC.other&&MC.other.length)notes.push(andList(MC.other)+" : à programmer depuis Metricool.");
  return `<fieldset class="mcnets" id="mcnets"><legend>Réseaux</legend>${list.map((n,i)=>`<label class="check${why[i]?" off":""}"><input type="checkbox" data-net="${esc(n.k)}"${pick.includes(n.k)?" checked":""}${why[i]?" disabled":""}> ${esc(n.label)}</label>`).join("")}</fieldset>${notes.length?`<p class="meta mcnote">${esc(notes.join(" "))}</p>`:""}`;
}
// Réseaux à envoyer : les cases cochées, ou le seul réseau de la marque.
function mcChosen(t,fs){
  const list=mcNetsFor(t);
  if(list.length<2)return list.map(n=>n.k);
  return fs?[...fs.querySelectorAll("input[data-net]:checked")].map(x=>x.dataset.net):mcPickOf(t);
}
const hm=v=>{const [h,m]=String(v||"").split(":");return h?Number(h)+"\u00a0h"+(m&&m!=="00"?"\u00a0"+m:""):"";}; // « 18 h 30 », sans coupure
const mcLive=t=>!!(t.sched&&!t.sched.past);
// Un post ne part dans Metricool qu'avec sa légende (une story n'en a pas).
const mcNoCap=t=>!isStory(t)&&!String(t.caption||"").trim();
const NOCAP="Impossible de programmer : ce post n'a pas de légende. Écris-la dans le champ « Légende », puis clique sur « Programmer ».";
let mcCapErr=null; // id du post dont on vient de refuser la programmation faute de légende
// À reprogrammer : changé depuis la programmation, ou plus validé par le client.
const mcStale=t=>mcLive(t)&&(t.sched.changed.length>0||stateOf(t)!=="ok");
// Prêt à programmer : validé, avec ses visuels, pas encore programmé, date pas encore passée.
const mcCan=t=>t.kind!=="client"&&stateOf(t)==="ok"&&slidesOf(t).length>0&&!t.sched&&String(t.date)>=todayIso;

/* ---------- Storrito : stories avec stickers ---------- */
// BOOT.st n'existe que pour l'agence, Storrito connecté ; « on » : un compte Instagram est choisi pour l'espace.
// Le client, lui, voit les stickers posés sur ses stories (slide.stk), en lecture seule.
const ST=canManage&&BOOT.st&&BOOT.st.on?BOOT.st:null;
const ST_SETUP=canManage&&BOOT.st&&!BOOT.st.on?(BOOT.st.setup||BOOT.admin||""):null;
const stOn=t=>!!ST&&isStory(t);
const STK=[["link","Lien","🔗"],["mention","Mention","@"],["group","Mention de groupe","@@"],["hashtag","Hashtag","#"],["location","Lieu","📍"],["poll","Sondage","☰"],["question","Question","?"],["quiz","Quiz","✓"],["countdown","Compte à rebours","⏱"],["slider","Curseur emoji","😍"],["music","Musique","♫"]];
const STK_NAME=Object.fromEntries(STK.map(x=>[x[0],x[1]]));
const STK_ICO=Object.fromEntries(STK.map(x=>[x[0],x[2]]));
const STK_DESIGN={
  link:[["default","Blanc"],["gray","Givré"],["black","Noir"],["rainbow","Arc-en-ciel"],["invisible","Invisible, sur un bouton du visuel"]],
  mention:[["default","Blanc"],["gray","Givré"],["rainbow","Arc-en-ciel"],["invisible","Invisible, sur un nom du visuel"]],
  hashtag:[["default","Blanc"],["gray","Givré"],["rainbow","Arc-en-ciel"],["invisible","Invisible, sur un hashtag du visuel"]],
  location:[["default","Blanc"],["gray","Givré"],["rainbow","Arc-en-ciel"]],
  music:[["simple","Simple"],["album-art","Pochette"],["vinyl","Vinyle"],["invisible","Invisible : la musique seule"]]
};
const STK_COLORS={poll:["black","pink","lavender","purple","orange","green","blue"],question:["white","black","pink","lavender","purple","orange","green","blue"],countdown:["black","white","purple","red","orange","yellow","green","blue"]};
const COLOR_FR={black:"Noir",white:"Blanc",pink:"Rose",lavender:"Lavande",purple:"Violet",orange:"Orange",green:"Vert",blue:"Bleu",red:"Rouge",yellow:"Jaune"};
const IG_HEX={black:"#0C1014",pink:"#FE0169",lavender:"#D402C6",purple:"#7536FA",orange:"#FF7A00",green:"#1DD04F",blue:"#0294F6",white:"#ffffff"};
const CD_HEX={black:"#262626",white:"#ffffff",purple:"#a307ba",red:"#ed4956",orange:"#fd8d32",yellow:"#fdcb5c",green:"#70c050",blue:"#3897f0"};
const SLIDER_COLORS=[["#ffffff","Blanc"],["#262626","Noir"],["#fe0169","Rose"],["#7536fa","Violet"],["#ff7a00","Orange"],["#1dd04f","Vert"],["#0294f6","Bleu"]];
const STK_NEW={link:{url:"",text:"",design:"default"},mention:{user:"",design:"default"},group:{users:[]},hashtag:{tag:"",design:"default"},location:{name:"",design:"default"},poll:{q:"",opts:["Oui","Non"],color:"black"},question:{q:"Posez-moi vos questions",color:"white"},quiz:{q:"",opts:["",""],ok:0},countdown:{title:"",end:"",color:"black"},slider:{q:"",emoji:"😍",color:"#ffffff"},music:{search:"",design:"simple"}};
const stkOf=x=>x&&x.stk&&Array.isArray(x.stk.items)&&x.stk.items.length?x.stk:null;
const stkCount=t=>slidesOf(t).reduce((a,x)=>a+(stkOf(x)?x.stk.items.length:0),0);
// Empreinte des stickers d'un écran : la visionneuse se redessine quand ils changent.
const stkSig=x=>{const k=stkOf(x);if(!k)return"";const j=JSON.stringify(k);let h=0;for(let i=0;i<j.length;i++)h=(h*31+j.charCodeAt(i))|0;return j.length+"."+(h>>>0).toString(36);};
const hostOf=u=>{try{return new URL(u).hostname.replace(/^www\./,"");}catch(e){return String(u||"");}};
const cdLabel=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v||"");return m?Number(m[3])+" "+MONTHS[Number(m[2])-1]+" "+m[1]+" à "+hm(m[4]+":"+m[5]):"";};
// Ce que dit un sticker, en quelques mots (liste de la fiche, description pour les lecteurs d'écran).
function stkWord(s){
  switch(s.t){
    case"link":return s.text||hostOf(s.url);
    case"mention":return"@"+s.user;
    case"group":return(s.users||[]).map(u=>"@"+u).join(", ");
    case"hashtag":return"#"+s.tag;
    case"location":return s.name||"";
    case"countdown":return[s.title,cdLabel(s.end)].filter(Boolean).join(", ");
    case"music":return s.search||"";
    default:return s.q||"";
  }
}
// Aperçu simplifié d'un sticker, aux proportions d'une story de 1080 × 1920 (var(--u) : 1 px de la story).
function stkVisual(s){
  const d=s.design||"default";
  if(d==="invisible")return `<span class="sk sk-inv" style="width:calc(var(--u)*${Number(s.w)||600});height:calc(var(--u)*${Number(s.h)||160})">${esc(STK_NAME[s.t])} invisible</span>`;
  const pill=(cls,ico,txt)=>`<span class="sk sk-pill ${cls} d-${esc(d)}">${ico?`<i aria-hidden="true">${ico}</i>`:""}<span>${esc(txt)}</span></span>`;
  switch(s.t){
    case"link":return pill("sk-link","🔗",s.text||hostOf(s.url));
    case"mention":return pill("sk-mention","","@"+s.user);
    case"hashtag":return pill("sk-hashtag","","#"+s.tag);
    case"location":return pill("sk-location","📍",s.name);
    case"group":{const n=(s.users||[]).length;return `<span class="sk sk-group"><b>@</b>${(s.users||[]).slice(0,3).map(()=>"<i></i>").join("")}${n>3?`<em>+${n-3}</em>`:""}</span>`;}
    case"poll":return `<span class="sk sk-card sk-poll">${s.q?`<span class="hd" style="background:${IG_HEX[s.color]||IG_HEX.black}">${esc(s.q)}</span>`:""}${(s.opts||[]).map(o=>`<span class="op">${esc(o)}</span>`).join("")}</span>`;
    case"question":{const w=!s.color||s.color==="white";return `<span class="sk sk-card sk-question" style="background:${IG_HEX[s.color]||"#fff"};color:${w?"#262626":"#fff"}">${s.q?`<span class="qq">${esc(s.q)}</span>`:""}<span class="in">Écrivez quelque chose…</span></span>`;}
    case"quiz":return `<span class="sk sk-card sk-quiz"><span class="hd">${esc(s.q)}</span>${(s.opts||[]).map((o,k)=>`<span class="op${k===Number(s.ok)?" ok":""}"><b>${"ABCD"[k]}</b>${esc(o)}</span>`).join("")}</span>`;
    case"countdown":{const l=s.color==="white"||s.color==="yellow";return `<span class="sk sk-card sk-cd" style="background:${CD_HEX[s.color]||CD_HEX.black};color:${l?"#262626":"#fff"}"><span class="tt">${esc(s.title||"Compte à rebours")}</span><span class="dd">${esc(cdLabel(s.end))}</span></span>`;}
    case"slider":return `<span class="sk sk-card sk-slider" style="background:${esc(s.color||"#ffffff")};color:${esc(s.tcolor||"#000000")}">${s.q?`<span class="qq">${esc(s.q)}</span>`:""}<span class="bar"><i>${esc(s.emoji||"😍")}</i></span></span>`;
    case"music":return d==="album-art"||d==="vinyl"?`<span class="sk sk-card sk-album${d==="vinyl"?" vinyl":""}"><span class="cover"></span><span class="tt">♫ ${esc(s.search)}</span></span>`:pill("sk-music","♫",s.search);
  }
  return "";
}
// Calque des stickers d'un écran : en colonne (en haut, au milieu ou en bas), ou placés à la main (centre en x, y).
// edit : l'aperçu de l'éditeur, où l'on fait glisser les stickers.
function stkLayer(x,edit){
  const k=stkOf(x); if(!k)return"";
  const all=k.items.map((s,i)=>({s,i})), col=all.filter(o=>o.s.x==null), free=all.filter(o=>o.s.x!=null);
  const w=o=>`<span class="stk-w" data-si="${o.i}"${edit?` title="${esc(STK_NAME[o.s.t])} : fais-le glisser pour le placer"`:""}>${stkVisual(o.s)}</span>`;
  const desc=k.items.map(s=>STK_NAME[s.t].toLowerCase()+(stkWord(s)?" « "+stkWord(s)+" »":"")).join(", ");
  return `<div class="stk${edit?" edit":""}" role="img" aria-label="${esc("Stickers : "+desc)}">${col.length?`<div class="stk-col at-${esc(k.pos||"bottom")}">${col.map(w).join("")}</div>`:""}${free.map(o=>`<div class="stk-free" style="left:${(o.s.x/10.8).toFixed(3)}%;top:${(o.s.y/19.2).toFixed(3)}%">${w(o)}</div>`).join("")}</div>`;
}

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
  const open=[...$$("dialog")].filter(d=>d.open).pop();
  if(open&&s.parentNode!==open)open.appendChild(s); else if(!open&&s.parentNode!==root)root.insertBefore(s,$("timeline"));
  s.className="status"+(err?" err":""); s.textContent=msg||"";
  if(msg&&!err)statusTimer=setTimeout(()=>{s.textContent="";},5000);
}
$("status").addEventListener("click",()=>setStatus(""));
$$("dialog").forEach(d=>d.addEventListener("close",()=>{const s=$("status");if(s.parentNode===d)root.insertBefore(s,$("timeline"));}));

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
  if($("bilanDlg")&&$("bilanDlg").open)renderBilan();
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
const askedBilan=(()=>{
  const q=new URLSearchParams(location.search), k=q.get("fc_bilan");
  if(k===null)return null;
  q.delete("fc_bilan");
  try{history.replaceState(history.state,"",location.pathname+(q.toString()?"?"+q:"")+(location.hash||"#stats"));}catch(e){}
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(k)?k:"";
})();
function initialTab(){
  if(askedBilan!==null&&tabOn("stats"))return"stats";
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
function tileInner(t,i){
  const r=reviews[t.id]||{}, has=!!fullUrl(t.media), up=upsOf(t.id), upPrev=!has&&up.find(u=>u.preview);
  let body;
  if(has) body=imgTag(t.media,i);
  else if(upPrev) body=imgTag({preview:upPrev.preview},i);
  else if(t.kind==="client") body=`<div class="ph"><span class="kicker">${esc(clientLabel())}</span><span class="subj">${esc(t.subject)}</span></div>`;
  else body=`<div class="ph"><span class="subj">${esc(t.subject)}</span>${canArrange?"<span>Déposez une ou plusieurs images, ou une vidéo</span>":"<span>Visuel à venir</span>"}</div>`;
  const left=has&&t.kind==="client"?`<span class="ctag">${esc(clientLabel())}</span>`:"";
  const st=stateOf(t);
  const big=st==="ok"?'<span class="stamp ok"><i>✓</i>Validé</span>':st==="fix"?'<span class="stamp fix"><i>✎</i>À modifier</span>':st==="todo"?'<span class="stamp todo"><i></i>À valider</span>':"";
  const right=mcTag(t)+noteTag(t)+(formatOf(t)==="reel"?SVG.reel:formatOf(t)==="carousel"?SVG.carousel:"");
  return body+big+`<div class="marks"><span class="l">${left}</span><span class="r">${right}</span></div><span class="date"><b>${esc(label(t.date))}</b><small>${esc(t.subject)}</small></span>`+(up.length?`<div class="busy"><span class="spin"></span><span data-upt="${t.id}">${upLabel(t.id)}</span></div>`:"");
}
// Programmé dans Metricool (agence) ; en orange s'il faut reprogrammer.
function mcTag(t){
  if(!mcLive(t))return"";
  const s=t.sched, bad=mcStale(t);
  const tip=s.via==="storrito"?(bad?"À reprogrammer sur Storrito":"Programmée sur Storrito : "+esc(label(s.date))+" à "+esc(hm(s.time))+" · @"+esc(s.user)):bad?"À reprogrammer dans Metricool":(s.draft?"Brouillon Metricool":"Programmé dans Metricool")+" : "+esc(label(s.date))+" à "+esc(hm(s.time))+" · "+esc(netsLabel(s.nets));
  return `<span class="tag-mc${bad?" bad":""}" title="${tip}">${SVG.clock}${esc(s.time)}</span>`;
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
    el.addEventListener("click",()=>openSheet(t.id));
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
    <div class="track" id="track">${sl.map((x,i)=>`<div class="slide" role="group" aria-label="${i+1} sur ${n}"${st?` data-stk="${esc(stkSig(x))}"`:""}>${x.type==="video"?`<button class="vplay" type="button" data-i="${i}" aria-label="Lire la vidéo${x.name?" "+esc(x.name):""}"><img alt="" decoding="async" ${i<2?"src":"data-src"}="${esc(x.full)}"><span class="pl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg></span><span class="vlab">Vidéo</span></button>`:`<img alt="" decoding="async" ${i<2?"src":"data-src"}="${esc(x.full)}">`}${st?stkLayer(x):""}</div>`).join("")}</div>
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
    const sb=$("stkbox"); if(sb&&sl[i]&&sb.dataset.sid!==String(sl[i].id))paintStk(t.id);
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
// Les stickers changent sans que la visionneuse soit redessinée : elle reste sur l'écran en cours.
function paintViewerStk(t,v){
  const tr=v.querySelector(".track"); if(!tr||!isStory(t))return;
  const sl=slidesOf(t);
  [...tr.children].forEach((s,i)=>{const x=sl[i]; if(!x)return; const h=stkLayer(x), sig=stkSig(x);
    if((s.dataset.stk||"")===sig)return; s.dataset.stk=sig;
    const old=s.querySelector(":scope > .stk"); if(old)old.remove(); if(h)s.insertAdjacentHTML("beforeend",h);});
}
// Remet la visionneuse en place sans la redessiner si ses visuels n'ont pas changé (elle reste sur le même visuel).
function mountViewer(t,keep){
  const slot=$("vslot"); if(!slot)return;
  if(keep){const tr=keep.querySelector(".track"), x=tr?tr.scrollLeft:0;slot.replaceWith(keep);if(tr)tr.scrollLeft=x;paintViewerStk(t,keep);return;}
  slot.insertAdjacentHTML("afterend",viewerHtml(t)); slot.remove(); wireViewer(t);
}

/* ---------- fiche d'un post ---------- */
let openId=null, confirmDel=false, cdelAsk=null, mcAsk=false, mcBusy=null;
const drafts={};
let pressAt=0, sheetLater=false;
$("sheet").addEventListener("pointerdown",()=>{pressAt=Date.now();},true);
const pressEnd=()=>{if(!pressAt)return;setTimeout(()=>{pressAt=0;if(sheetLater){sheetLater=false;if($("dlg").open&&openId)fillSheet(openId,true);}},0);};
["pointerup","pointercancel","dragend"].forEach(n=>addEventListener(n,pressEnd,true));
function openSheet(id){if(id!==openId){vIdx=0;rmAsk=null;cdelAsk=null;mcAsk=false;mcCapErr=null;stAsk=false;stkEd=null;}openId=id;confirmDel=false;fillSheet(id,false);if(!$("dlg").open)$("dlg").showModal();}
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
      media.innerHTML=`<video playsinline preload="auto" poster="${esc(x.full)}" src="${esc(x.video)}"></video>`+stkLayer(x);
      const v=vid=media.querySelector("video"); v.muted=stMuted;
      v.addEventListener("ended",()=>{if(vid===v)next();});
      v.addEventListener("error",()=>{if(vid!==v)return;vid=null;media.innerHTML=`<img alt="" src="${esc(x.full)}"><p class="vbox-err st-err">Ce navigateur ne sait pas lire cette vidéo. <a href="${esc(x.video)}" download>Télécharger la vidéo</a></p>`;acc=0;t0=performance.now();});
      play();
    }else{
      media.innerHTML=`<img alt="" src="${esc(x.full)}">`+stkLayer(x);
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
  // Pendant un clic dans la fiche, on attend le relâchement : sinon le bouton serait remplacé sous la souris et le clic perdu
  // (ex. : on tape la légende puis on clique aussitôt sur « Programmer » ; quitter le champ enregistre la légende et redessine).
  if(refresh&&pressAt&&Date.now()-pressAt<3000){sheetLater=true;return;}
  // pendant une saisie, ne pas écraser les champs en cours
  const ae=root.activeElement;
  if(refresh&&ae&&$("sheet").contains(ae)&&(ae.tagName==="TEXTAREA"||ae.tagName==="SELECT"||/^(text|url|date|time|number|datetime-local)$/.test(ae.type||"")))return;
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
    ${stkBoxHtml(t)}
    ${st?"":`<label class="check"><input type="checkbox" id="fclient" ${t.kind==="client"?"checked":""}> ${esc(clientLabel())}</label>
    <div class="field">
      <span class="lab">Format</span>
      <div class="status-pick" role="radiogroup" aria-label="Format">
        ${Object.entries(FMT).map(([v,l])=>`<label><input type="radio" name="fformat" value="${v}" ${formatOf(t)===v?"checked":""}> ${l}</label>`).join("")}
      </div>
    </div>`}`:(formatOf(t)?`<p class="meta" style="margin:0">Format : ${FMT[formatOf(t)]}</p>`:"")}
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
    ${stOn(t)?stBoxHtml(t):mcBoxHtml(t)+(st&&ST_SETUP?`<p class="meta sthint">Pour poser des stickers sur cette story (lien, sondage, musique…) et la programmer avec, choisis son compte Instagram Storrito dans les <a href="${esc(ST_SETUP)}" target="_blank" rel="noopener">réglages de l'espace</a>.</p>`:"")}
    ${commentsHtml(t)}
    ${canManage?`<div class="confirm" id="delzone">${confirmDel?`${st?"Supprimer cette story et ses écrans ?":"Supprimer ce post et son visuel ?"}${mcLive(t)?(st?" Elle sera aussi retirée de "+(t.sched.via==="storrito"?"Storrito":"Metricool")+".":" Il sera aussi retiré de Metricool."):""} <button class="btn danger sm" id="delyes" type="button">Oui, supprimer</button><button class="btn ghost sm" id="delno" type="button">Annuler</button>`:`<button class="btn danger sm" id="del" type="button">${st?"Supprimer la story":"Supprimer le post"}</button>`}</div>`:""}
  </div>`;
  mountViewer(t,keep);
  const th=$("thread"); if(th)th.scrollTop=th.scrollHeight;
  wireSheet(t);
}
// Légende Instagram : l'agence l'écrit, le client la lit et la valide avec le visuel. Pas de légende pour une story.
function captionHtml(t){
  if(isStory(t)||t.kind==="client")return"";
  if(canManage)return `<div class="field"><label for="fcap">Légende <span class="capn" id="fcapn">${(t.caption||"").length} / 2200</span></label><textarea id="fcap" class="cap${mcCapErr===t.id?" err":""}" maxlength="2200"${mcCapErr===t.id?' aria-invalid="true" aria-describedby="mcnocap"':""} placeholder="Le texte du post sur Instagram. Le client le lit et le valide avec le visuel.">${esc(t.caption||"")}</textarea></div>`;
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
  const nets=mcNetsFor(t);
  if(!s&&!nets.length)return h+`<p class="meta" style="margin:0">${st&&MC_NETS.length?"Les stories ne se programment que sur Instagram et Facebook : connecte l'un des deux à la marque <b>"+esc(MC.brand)+"</b> dans Metricool.":"Aucun réseau à programmer sur la marque <b>"+esc(MC.brand)+"</b> : connecte-lui Instagram ou Facebook dans Metricool, puis clique sur « Actualiser la liste » dans les <a href=\""+esc(BOOT.admin)+"\" target=\"_blank\" rel=\"noopener\">réglages de l'espace</a>."}</p></div>`;
  if(s){
    h+=`<p class="mcok">${s.draft?`Envoyé${e} en brouillon pour le`:`✓ Programmé${e} le`} <b>${esc(longLabel(s.date))} à ${esc(hm(s.time))}</b> sur <b>${esc(s.brand)}</b>${s.n>1?` · ${s.n} stories`:""} · ${esc(netsLabel(s.nets))}</p>`;
    if(s.past)return h+`<p class="meta" style="margin:0">Date passée : ${what} est normalement en ligne. <a href="${esc(s.planner)}" target="_blank" rel="noopener">Ouvrir Metricool ↗</a></p></div>`;
    const ch={date:"la date",media:st?"les écrans":"les visuels",caption:"la légende"};
    if(s.changed.length)h+=`<p class="mcwarn">Modifié depuis la programmation : ${s.changed.map(k=>ch[k]).join(", ")}. Reprogramme pour mettre Metricool à jour.</p>`;
    if(stateOf(t)!=="ok")h+=`<p class="mcwarn">Le client a retiré sa validation depuis : vérifie ${what} dans Metricool, ou annule la programmation.</p>`;
    if(!mcAsk&&stateOf(t)==="ok"&&n)h+=mcNetsHtml(t);
    h+=mcAsk?`<div class="confirm">Retirer ${what} de Metricool ? <button class="btn danger sm" id="mcyes" type="button">Oui, retirer</button><button class="btn ghost sm" id="mcno" type="button">Non</button></div>`
      :`<div class="mcrow">${stateOf(t)==="ok"&&n?`<label class="mct">Heure <input type="time" id="mctime" value="${esc(s.time)}"></label><button class="btn sm${s.changed.length?"":" ghost"}" id="mcgo" type="button">Reprogrammer</button>`:""}<button class="linkbtn" id="mccancel" type="button">Annuler la programmation</button><a class="linkbtn" href="${esc(s.planner)}" target="_blank" rel="noopener">Ouvrir Metricool ↗</a></div>`;
    if(mcCapErr===t.id)h+=`<p class="mcerr" id="mcnocap" role="alert">${NOCAP}</p>`;
    return h+`</div>`;
  }
  if(stateOf(t)!=="ok")return h+`<p class="meta" style="margin:0">Le bouton « Programmer » apparaît quand ${what} est validé${e}.</p></div>`;
  if(!n)return h+`<p class="meta" style="margin:0">Ajoute d'abord ${st?"les écrans":"les visuels"}.</p></div>`;
  if(String(t.date)<todayIso)return h+`<p class="meta" style="margin:0">La date de ${what} est passée : change-la pour ${st?"la":"le"} programmer.</p></div>`;
  h+=mcNetsHtml(t);
  h+=`<div class="mcrow"><label class="mct">Heure <input type="time" id="mctime" value="${esc(MC.time||"18:00")}"></label><label class="check"><input type="checkbox" id="mcdraft"> Brouillon</label><button class="btn sm" id="mcgo" type="button">Programmer</button></div>`;
  h+=`<p class="meta" style="margin:0">Le ${esc(longLabel(t.date))} sur <b>${esc(MC.brand)}</b>${nets.length<2?" ("+esc(netsLabel(nets.map(x=>x.k)))+")":""}${st&&n>1?` : ${n} stories, à une minute d'écart`:""}.</p>`;
  if(mcCapErr===t.id)h+=`<p class="mcerr" id="mcnocap" role="alert">${NOCAP}</p>`;
  return h+`</div>`;
}
/* ---------- stickers d'un écran de story (agence, compte Storrito choisi) ---------- */
let stkEd=null; // sticker en cours de saisie : { tid, sid, i (rang, ou "new"), d (brouillon) }
function stkBoxHtml(t){
  if(!stOn(t))return"";
  const sl=slidesOf(t), n=sl.length; if(!n)return"";
  const i=Math.min(vIdx,n-1), x=sl[i], k=stkOf(x), items=k?k.items:[], no=ST.unsupported||[];
  if(stkEd&&(stkEd.tid!==t.id||stkEd.sid!==x.id))stkEd=null;
  const ed=stkEd, pos=(k&&k.pos)||"bottom";
  const row=(s,j)=>`<li class="sk-row${ed&&ed.i===j?" on":""}"><div class="sk-line"><span class="sk-ic" aria-hidden="true">${esc(STK_ICO[s.t])}</span><span class="sk-sum"><b>${esc(STK_NAME[s.t])}</b>${stkWord(s)?" "+esc(stkWord(s)):""}${s.x!=null?' <span class="sk-tag">placé à la main</span>':""}${no.includes(s.t)?` <span class="sk-tag bad">pas proposé à @${esc(ST.user)}</span>`:""}</span><span class="sk-acts">${ed&&ed.i===j?"":`<button class="linkbtn" type="button" data-sk="edit" data-i="${j}">Modifier</button>`}${j>0?`<button class="sk-mv" type="button" data-sk="up" data-i="${j}" aria-label="Monter ce sticker">↑</button>`:""}${j<items.length-1?`<button class="sk-mv" type="button" data-sk="down" data-i="${j}" aria-label="Descendre ce sticker">↓</button>`:""}<button class="linkbtn" type="button" data-sk="rm" data-i="${j}">Retirer</button></span></div>${ed&&ed.i===j?stkFormHtml(ed.d):""}</li>`;
  const add=ed&&ed.i==="new"?`<div class="sk-new"><p class="sk-newt">Nouveau sticker : ${esc(STK_NAME[ed.d.t].toLowerCase())}</p>${stkFormHtml(ed.d)}</div>`
    :items.length<8?`<div class="field"><label for="stkAdd">Ajouter un sticker</label><select id="stkAdd"><option value="">Choisir…</option>${STK.map(([v,l])=>`<option value="${v}"${no.includes(v)?" disabled":""}>${l}${no.includes(v)?" (pas proposé à ce compte)":""}</option>`).join("")}</select></div>`
    :`<p class="meta" style="margin:0">8 stickers au plus par écran.</p>`;
  return `<div class="box stkbox" id="stkbox" data-sid="${esc(x.id)}">
    <h3>Stickers${n>1?` <span class="sk-n">· écran ${i+1} sur ${n}</span>`:""}</h3>
    <div class="stk-ed">
      <div class="stk-prev" id="stkPrev"><img alt="" src="${esc(x.thumb||x.full)}" draggable="false"><span class="safe" aria-hidden="true"></span>${stkLayer(x,true)}</div>
      <div class="stk-side">
        ${items.length?`<ol class="sk-list" id="stkList">${items.map(row).join("")}</ol>`:`<p class="meta" style="margin:0">Aucun sticker sur cet écran.</p>`}
        ${add}
        ${items.some(s=>s.x==null)?`<div class="field"><span class="lab">Stickers en colonne</span><div class="seg" id="stkPos" role="group" aria-label="Position des stickers en colonne">${[["top","En haut"],["center","Au milieu"],["bottom","En bas"]].map(([v,l])=>`<button type="button" data-pos="${v}" aria-pressed="${pos===v}">${l}</button>`).join("")}</div></div>`:""}
      </div>
    </div>
    <p class="meta" style="margin:0">${n>1?"Change d'écran dans la visionneuse pour poser ses stickers. ":""}Fais glisser un sticker dans l'aperçu pour le placer où tu veux ; le cadre en pointillés montre la partie qu'Instagram ne recouvre pas. Le client voit les stickers sur sa story.</p>
  </div>`;
}
function stkFormHtml(d){
  const f=(id,lab,inp)=>`<div class="field"><label for="${id}">${lab}</label>${inp}</div>`;
  const txt=(k,lab,ph,max,type,extra)=>f("skf-"+k,lab,`<input id="skf-${k}" data-f="${k}" type="${type||"text"}" value="${esc(d[k]??"")}"${ph?` placeholder="${esc(ph)}"`:""}${max?` maxlength="${max}"`:""}${extra||""}>`);
  const sel=(k,lab,opts)=>f("skf-"+k,lab,`<select id="skf-${k}" data-f="${k}">${opts.map(([v,l])=>`<option value="${esc(v)}"${String(d[k])===String(v)?" selected":""}>${esc(l)}</option>`).join("")}</select>`);
  const opts=()=>`<div class="field"><span class="lab">Réponses (2 à 4)</span><div class="sk-opts">${[0,1,2,3].map(j=>`<input data-o="${j}" type="text" maxlength="30" value="${esc((d.opts||[])[j]||"")}" placeholder="Réponse ${j+1}${j>1?" (facultative)":""}" aria-label="Réponse ${j+1}">`).join("")}</div></div>`;
  const colors=k=>sel("color","Couleur",STK_COLORS[k].map(c=>[c,COLOR_FR[c]]));
  let h="";
  switch(d.t){
    case"link":h=txt("url","Adresse du lien","https://…",2000,"url")+txt("text","Texte du sticker",hostOf(d.url)||"Réserver",40);break;
    case"mention":h=txt("user","Compte Instagram (sans @)","nomducompte",31);break;
    case"group":h=f("skf-users","Comptes Instagram, de 2 à 20, séparés par des virgules",`<input id="skf-users" data-f="users" type="text" value="${esc(Array.isArray(d.users)?d.users.join(", "):d.users||"")}" placeholder="anna, ben, carla">`);break;
    case"hashtag":h=txt("tag","Hashtag (sans #)","colmar",61);break;
    case"location":h=txt("name","Lieu","Colmar",80);break;
    case"poll":h=txt("q","Question (facultative)","Plutôt…",80)+opts()+colors("poll");break;
    case"question":h=txt("q","Question","Posez-moi vos questions",80)+colors("question");break;
    case"quiz":h=txt("q","Question","",80)+opts()+sel("ok","Bonne réponse",[0,1,2,3].map(j=>[j,"Réponse "+(j+1)+((d.opts||[])[j]?" : "+d.opts[j]:"")]));break;
    case"countdown":h=txt("title","Titre","Lancement",30)+txt("end","Fin du compte à rebours","",0,"datetime-local")+colors("countdown");break;
    case"slider":h=txt("q","Question (facultative)","",80)+txt("emoji","Emoji","😍",12)+sel("color","Couleur du curseur",SLIDER_COLORS);break;
    case"music":h=txt("search","Titre et artiste","Beautiful Day U2",100)+`<p class="meta" style="margin:0">Storrito cherche la chanson sur Instagram juste avant la publication. Un compte professionnel n'a que la bibliothèque libre de droits de Meta. Une image avec musique devient une vidéo de 15 secondes.</p>`;break;
  }
  if(STK_DESIGN[d.t])h+=sel("design","Style",STK_DESIGN[d.t]);
  if(d.design==="invisible")h+=`<div class="row">${txt("w","Largeur (px)","600",0,"number",' min="120" max="1000" step="10"')}${txt("h","Hauteur (px)","160",0,"number",' min="120" max="1000" step="10"')}</div><p class="meta" style="margin:0">Zone cliquable sans dessin, posée sur ce que montre déjà le visuel (un bouton, un nom). Les tailles sont en pixels de la story (1080 × 1920). Fais-la glisser dans l'aperçu pour la placer.</p>`;
  return `<div class="sk-form" id="stkForm">${h}<p class="mcerr" id="stkErr" role="alert"${d._err?"":" hidden"}>${esc(d._err||"")}</p><div class="row"><button class="btn sm" type="button" data-sk="ok">${d._new?"Ajouter":"Enregistrer"}</button><button class="btn ghost sm" type="button" data-sk="cancel">Annuler</button></div></div>`;
}
// Le brouillon devient un sticker prêt à enregistrer ; err : ce qui manque, dit comme le serveur.
function stkFromDraft(d){
  const s={t:d.t}, tr=v=>String(v??"").trim();
  if(STK_DESIGN[d.t])s.design=d.design||STK_DESIGN[d.t][0][0];
  const user=v=>tr(v).replace(/^@/,"");
  const okUser=v=>/^[A-Za-z0-9._]{1,30}$/.test(v);
  let err="";
  switch(d.t){
    case"link":s.url=tr(d.url);s.text=tr(d.text);if(!/^https?:\/\/[^\s/.]+(\.[^\s/.]+)+/i.test(s.url))err="L'adresse du lien doit commencer par https://.";break;
    case"mention":s.user=user(d.user);if(!okUser(s.user))err="Écris le nom du compte Instagram, sans espace (lettres, chiffres, point, tiret bas).";break;
    case"group":{const seen=new Set();s.users=(Array.isArray(d.users)?d.users:String(d.users||"").split(/[,;\s]+/)).map(user).filter(u=>u&&!seen.has(u.toLowerCase())&&seen.add(u.toLowerCase()));if(s.users.some(u=>!okUser(u)))err="Un des comptes n'est pas un nom Instagram valable.";else if(s.users.length<2||s.users.length>20)err="De 2 à 20 comptes Instagram différents.";break;}
    case"hashtag":s.tag=tr(d.tag).replace(/^#/,"");if(!/^[\p{L}\p{N}_]{1,60}$/u.test(s.tag))err="Un hashtag s'écrit d'un seul mot, sans espace ni ponctuation.";break;
    case"location":s.name=tr(d.name);if(!s.name)err="Écris le nom du lieu.";break;
    case"poll":case"quiz":s.q=tr(d.q);s.opts=(d.opts||[]).map(tr).filter(Boolean).slice(0,4);if(d.t==="poll")s.color=d.color||"black";else{s.ok=Math.min(Number(d.ok)||0,Math.max(0,s.opts.length-1));if(!s.q)err="Écris la question.";}if(!err&&s.opts.length<2)err="Il faut au moins deux réponses.";break;
    case"question":s.q=tr(d.q);s.color=d.color||"white";break;
    case"countdown":s.title=tr(d.title);s.end=tr(d.end).slice(0,16);s.color=d.color||"black";if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s.end))err="Choisis la date et l'heure de fin.";else if(new Date(s.end)<=new Date())err="La fin du compte à rebours est déjà passée.";break;
    case"slider":s.q=tr(d.q);s.emoji=tr(d.emoji)||"😍";s.color=d.color||"#ffffff";s.tcolor=s.color==="#ffffff"?"#000000":"#ffffff";break;
    case"music":s.search=tr(d.search);if(!s.search)err="Écris le titre et l'artiste de la chanson.";break;
  }
  if(d.x!=null&&d.y!=null){s.x=d.x;s.y=d.y;}
  if(s.design==="invisible"){s.w=Math.min(1000,Math.max(120,Number(d.w)||600));s.h=Math.min(1000,Math.max(120,Number(d.h)||160));}
  return {s,err};
}
// Enregistre les stickers d'un écran : affichés tout de suite, remis comme avant si le serveur refuse.
async function stkSave(tid,sid,items,pos,msg){
  const t=tiles.find(x=>x.id===tid), x=t&&slidesOf(t).find(y=>y.id===sid); if(!x)return false;
  const old=x.stk, stk=items.length?{pos:pos||"bottom",items}:null;
  if(stk)x.stk=stk; else delete x.stk;
  rerender();
  const res=await write(()=>api("slides/"+sid+"/stickers",{body:{stickers:stk||{items:[]}}}).catch(e=>({err:e})));
  if(res&&res.tile){putTile(res.tile);rerender();if(msg)setStatus(msg);return true;}
  if(old)x.stk=old; else delete x.stk;
  rerender(); setStatus(res&&res.err?errMsg(res.err):"Les stickers n'ont pas été enregistrés.",true);
  return false;
}
function paintStk(tid){
  const t=tiles.find(x=>x.id===tid), b=$("stkbox"); if(!t||!b)return;
  b.outerHTML=stkBoxHtml(t); wireStk(t);
}
function wireStk(t){
  const box=$("stkbox"); if(!box)return;
  const id=t.id, sid=box.dataset.sid, x=slidesOf(t).find(y=>String(y.id)===sid); if(!x)return;
  // L'écran est relu à chaque fois : un enregistrement remplace la story (et ses écrans) dans la liste.
  const cur=()=>{const tt=tiles.find(z=>z.id===id);return (tt&&slidesOf(tt).find(y=>String(y.id)===sid))||x;};
  const items=()=>{const k=stkOf(cur());return k?k.items.map(s=>({...s})):[];};
  const pos=()=>{const k=stkOf(cur());return (k&&k.pos)||"bottom";};
  const sync=()=>{
    const fm=$("stkForm"); if(!fm||!stkEd)return;
    fm.querySelectorAll("[data-f]").forEach(el=>{stkEd.d[el.dataset.f]=el.value;});
    if(fm.querySelector("[data-o]"))stkEd.d.opts=[...fm.querySelectorAll("[data-o]")].map(el=>el.value);
  };
  box.addEventListener("input",e=>{if(e.target.closest("#stkForm"))sync();});
  box.addEventListener("change",e=>{
    if(e.target.id==="stkAdd"){const v=e.target.value;if(!v)return;stkEd={tid:id,sid:x.id,i:"new",d:{t:v,...JSON.parse(JSON.stringify(STK_NEW[v])),_new:true}};paintStk(id);const f=$("stkForm");const first=f&&f.querySelector("input,select");if(first)first.focus();return;}
    if(e.target.closest("#stkForm")){sync();if(e.target.dataset.f==="design")paintStk(id);}
  });
  box.addEventListener("click",async e=>{
    const pb=e.target.closest("[data-pos]");
    if(pb){if(pb.dataset.pos!==pos())stkSave(id,x.id,items(),pb.dataset.pos);return;}
    const b=e.target.closest("[data-sk]"); if(!b)return;
    const a=b.dataset.sk, j=Number(b.dataset.i), list=items();
    if(a==="edit"){stkEd={tid:id,sid:x.id,i:j,d:JSON.parse(JSON.stringify(list[j]))};paintStk(id);const f=$("stkForm");const first=f&&f.querySelector("input,select");if(first)first.focus();}
    else if(a==="cancel"){stkEd=null;paintStk(id);}
    else if(a==="rm"){list.splice(j,1);if(stkEd&&stkEd.i!=="new")stkEd=null;stkSave(id,x.id,list,pos(),"Sticker retiré.");}
    else if(a==="up"||a==="down"){const k=a==="up"?j-1:j+1;[list[j],list[k]]=[list[k],list[j]];stkEd=null;stkSave(id,x.id,list,pos());}
    else if(a==="ok"&&stkEd){
      sync();
      const {s,err}=stkFromDraft(stkEd.d);
      if(!err&&s.t==="music"&&list.some((y,k)=>y.t==="music"&&k!==stkEd.i)){stkEd.d._err="Une seule musique par écran.";paintStk(id);return;}
      if(err){stkEd.d._err=err;paintStk(id);const m=$("stkErr");if(m)m.scrollIntoView({block:"nearest"});return;}
      const isNew=stkEd.i==="new"; if(isNew)list.push(s); else list[stkEd.i]=s;
      const keep=stkEd; stkEd=null;
      const ok=await stkSave(id,x.id,list,pos(),isNew?"Sticker ajouté ✓":"Sticker enregistré ✓");
      if(!ok){stkEd=keep;delete keep.d._err;paintStk(id);}
    }
  });
  // Glisser un sticker dans l'aperçu : il est placé à la main (son centre, en pixels de la story, dans la zone visible).
  const prev=$("stkPrev"); if(!prev)return;
  prev.querySelectorAll(".stk-w").forEach(el=>{
    el.addEventListener("pointerdown",e=>{
      if(e.button)return;
      e.preventDefault();
      const r=prev.getBoundingClientRect(), b=el.getBoundingClientRect(), i=Number(el.dataset.si);
      const hw=b.width/r.width*540, hh=b.height/r.height*960; // demi-taille du sticker, en pixels de la story
      let cx=(b.left+b.width/2-r.left)/r.width*1080, cy=(b.top+b.height/2-r.top)/r.height*1920;
      const dx=e.clientX-(b.left+b.width/2), dy=e.clientY-(b.top+b.height/2);
      let wrap=el.parentElement, moved=false;
      const place=()=>{
        const x0=60+hw, x1=1020-hw, y0=250+hh, y1=1620-hh;
        cx=x0<=x1?Math.min(x1,Math.max(x0,cx)):540; cy=y0<=y1?Math.min(y1,Math.max(y0,cy)):935;
        wrap.style.left=(cx/10.8)+"%"; wrap.style.top=(cy/19.2)+"%";
      };
      const move=ev=>{
        if(!moved){
          if(Math.abs(ev.clientX-e.clientX)+Math.abs(ev.clientY-e.clientY)<4)return;
          moved=true; prev.classList.add("dragging");
          if(!wrap.classList.contains("stk-free")){const w=document.createElement("div");w.className="stk-free";prev.querySelector(".stk").appendChild(w);w.appendChild(el);wrap=w;}
        }
        cx=(ev.clientX-dx-r.left)/r.width*1080; cy=(ev.clientY-dy-r.top)/r.height*1920; place();
      };
      const up=()=>{
        removeEventListener("pointermove",move); removeEventListener("pointerup",up); removeEventListener("pointercancel",up);
        prev.classList.remove("dragging");
        if(!moved){const list=items();stkEd={tid:id,sid:x.id,i:i,d:JSON.parse(JSON.stringify(list[i]))};paintStk(id);return;}
        const list=items(); list[i]={...list[i],x:Math.round(cx),y:Math.round(cy)};
        if(stkEd&&stkEd.i===i){stkEd.d.x=list[i].x;stkEd.d.y=list[i].y;}
        stkSave(id,x.id,list,pos());
      };
      addEventListener("pointermove",move); addEventListener("pointerup",up); addEventListener("pointercancel",up);
    });
  });
  // Un sticker placé à la main peut revenir dans la colonne.
  const fm=$("stkForm");
  if(fm&&stkEd&&stkEd.i!=="new"&&stkEd.d.x!=null){
    fm.querySelector(".row:last-child").insertAdjacentHTML("beforeend",`<button class="linkbtn" type="button" id="stkUnplace">Remettre dans la colonne</button>`);
    $("stkUnplace").onclick=()=>{const list=items(), j=stkEd.i;delete list[j].x;delete list[j].y;stkEd=null;stkSave(id,x.id,list,pos(),"Sticker remis dans la colonne.");};
  }
}

/* ---------- programmation Storrito : la story et ses stickers, écran par écran ---------- */
let stAsk=false, stBusy=null; const stFbPick={};
const ST_WORD={scheduled:"programmé",executed:"publié",failed:"en échec",canceled:"annulé"};
// Les stickers qu'Instagram ne propose pas au compte de l'espace, parmi ceux de la story.
function stBad(t){
  const no=(ST&&ST.unsupported)||[], out=[];
  slidesOf(t).forEach(x=>{const k=stkOf(x);(k?k.items:[]).forEach(s=>{const nm=STK_NAME[s.t].toLowerCase();if(no.includes(s.t)&&!out.includes(nm))out.push(nm);});});
  return out;
}
const stCan=t=>stOn(t)&&stateOf(t)==="ok"&&slidesOf(t).length>0&&!t.sched&&String(t.date)>=todayIso&&!stBad(t).length;
function stFbRow(t,cur){
  if(!ST.fbAvail)return"";
  const on=t.id in stFbPick?stFbPick[t.id]:cur;
  return `<label class="check"><input type="checkbox" id="stfb"${on?" checked":""}> Aussi en story Facebook${ST.fbName?" ("+esc(ST.fbName)+")":""}</label>`;
}
function stBoxHtml(t){
  const s=t.sched, n=slidesOf(t).length, sr=s&&s.via==="storrito"?s:null;
  let h=`<div class="box mc st" id="stbox"><h3>Programmation Storrito</h3>`;
  if(stBusy&&stBusy.id===t.id)return h+`<p class="meta" style="margin:0"><span class="spin"></span> ${esc(stBusy.msg)}</p></div>`;
  const bad=stBad(t), badMsg=bad.length?`<p class="mcerr" role="alert">Instagram ne propose pas ${bad.length>1?"les stickers":"le sticker"} ${esc(andList(bad))} au compte @${esc(ST.user)} : retire-${bad.length>1?"les":"le"} pour programmer la story.</p>`:"";
  if(sr){
    const sc=sr.screens||[];
    h+=`<p class="mcok">✓ Programmée le <b>${esc(longLabel(sr.date))} à ${esc(hm(sr.time))}</b> sur <b>@${esc(sr.user)}</b>${sr.n>1?` · ${sr.n} écrans`:""}${sr.fb?" · aussi en story Facebook":""}</p>`;
    if(sr.checked&&sc.length)h+=`<ol class="st-screens" id="stScreens">${sc.map((x,i)=>`<li class="${esc(x.status)}"><span>${sc.length>1?"Écran "+(i+1)+" : ":""}${esc(ST_WORD[x.status]||x.status)}${x.error?" ("+esc(x.error)+")":""}</span>${x.preview?`<a class="linkbtn" href="${esc(x.preview)}" target="_blank" rel="noopener">Voir l'aperçu ↗</a>`:""}</li>`).join("")}</ol><p class="meta" style="margin:0">Vérifié le ${esc(when(sr.checked*1000))}.</p>`;
    else h+=`<p class="meta" style="margin:0">« Vérifier » montre où en est chaque écran, avec l'image préparée par Storrito (fond et stickers).</p>`;
    if(sr.warn)h+=`<p class="mcwarn">Storrito a signalé : ${esc(sr.warn)}</p>`;
    if(!sr.past){
      const ch={date:"la date",media:"les écrans",stickers:"les stickers"};
      if(sr.changed.length)h+=`<p class="mcwarn">${sr.changed.includes("media")&&sr.n<n?"Tous les écrans ne sont pas partis. ":""}Modifiée depuis la programmation : ${sr.changed.map(k=>ch[k]).join(", ")}. Reprogramme pour mettre Storrito à jour.</p>`;
      if(stateOf(t)!=="ok")h+=`<p class="mcwarn">Le client a retiré sa validation depuis : vérifie la story, ou annule la programmation.</p>`;
    }
    h+=badMsg;
    if(stAsk)return h+`<div class="confirm">Retirer la story de Storrito ? <button class="btn danger sm" id="styes" type="button">Oui, retirer</button><button class="btn ghost sm" id="stno" type="button">Non</button></div></div>`;
    const can=!sr.past&&stateOf(t)==="ok"&&n&&!bad.length;
    if(can)h+=stFbRow(t,sr.fb);
    return h+`<div class="mcrow">${can?`<label class="mct">Heure <input type="time" id="sttime" value="${esc(sr.time)}"></label><button class="btn sm${sr.changed.length?"":" ghost"}" id="stgo" type="button">Reprogrammer</button>`:""}<button class="linkbtn" id="stcheck" type="button">Vérifier</button>${sr.past?"":`<button class="linkbtn" id="stcancel" type="button">Annuler la programmation</button>`}</div></div>`;
  }
  if(mcLive(t))h+=`<p class="meta" style="margin:0">Cette story est programmée dans Metricool, sans sticker${mcStale(t)?"":" ("+esc(hm(s.time))+")"}. La programmer ici la retire de Metricool.</p>`;
  if(stateOf(t)!=="ok")return h+`<p class="meta" style="margin:0">Le bouton « Programmer » apparaît quand la story est validée.</p></div>`;
  if(!n)return h+`<p class="meta" style="margin:0">Ajoute d'abord les écrans.</p></div>`;
  if(String(t.date)<todayIso)return h+`<p class="meta" style="margin:0">La date de la story est passée : change-la pour la programmer.</p></div>`;
  if(bad.length)return h+badMsg+`</div>`;
  const ns=stkCount(t);
  h+=stFbRow(t,ST.fb);
  h+=`<div class="mcrow"><label class="mct">Heure <input type="time" id="sttime" value="${esc(ST.time||"12:00")}"></label><button class="btn sm" id="stgo" type="button">Programmer</button></div>`;
  return h+`<p class="meta" style="margin:0">Le ${esc(longLabel(t.date))} sur <b>@${esc(ST.user)}</b>${n>1?`, ${n} écrans à une minute d'écart`:""}${ns?", avec "+(ns>1?"leurs "+ns+" stickers":"son sticker"):", sans sticker"}. Storrito prépare chaque écran : compte jusqu'à une minute par écran.</p></div>`;
}
// Envoie la story écran par écran (une requête courte par écran) ; onStep(i, n) avant chaque envoi.
// Message d'échec d'un envoi : dit combien d'écrans sont déjà partis.
const stErr=r=>(r.done?r.done+" écran"+(r.done>1?"s":"")+" sur "+r.n+" programmé"+(r.done>1?"s":"")+". ":"")+errMsg(r.err);
async function stRun(t,time,fb,onStep){
  const n=slidesOf(t).length, warns=[];
  for(let i=0;i<n;i++){
    if(onStep)onStep(i,n);
    const res=await write(()=>api("tiles/"+t.id+"/storrito",{body:{time,fb,screen:i}}).catch(e=>({err:e})));
    if(res&&res.tile)putTile(res.tile);
    if(!res||res.err)return {err:res&&res.err?res.err:{code:"fail"},done:i,n,warns};
    (res.warns||[]).forEach(w=>warns.push(w));
    if(res.next==null)break;
  }
  return {ok:true,warns};
}
async function mcSchedule(id,time,draft,nets){
  mcBusy=id; rerender();
  const res=await write(()=>api("tiles/"+id+"/schedule",{body:{time,draft,nets}}).catch(e=>({err:e})));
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
  on("fcap","input",e=>{const c=$("fcapn");if(c)c.textContent=e.target.value.length+" / 2200";clearTimeout(capT);capT=setTimeout(saveCap,900);
    if(mcCapErr===id&&e.target.value.trim()){mcCapErr=null;e.target.classList.remove("err");e.target.removeAttribute("aria-invalid");const m=$("mcnocap");if(m)m.remove();const s=$("status");if(s&&s.textContent===NOCAP)setStatus("");}});
  on("fcap","change",saveCap);
  on("mcnets","change",()=>{mcPick[id]=[...$("mcnets").querySelectorAll("input[data-net]:checked")].map(x=>x.dataset.net);});
  on("mcgo","click",async()=>{
    const time=$("mctime")?$("mctime").value:"", draft=!!($("mcdraft")&&$("mcdraft").checked);
    if(!/^\d{2}:\d{2}$/.test(time)){setStatus("Choisis une heure de publication.",true);return;}
    const cur0=tiles.find(x=>x.id===id), nets=cur0?mcChosen(cur0,$("mcnets")):[];
    if(!nets.length){setStatus("Coche au moins un réseau.",true);return;}
    saveCap();
    const cur=tiles.find(x=>x.id===id);
    if(cur&&mcNoCap(cur)){
      mcCapErr=id; setStatus(NOCAP,true); fillSheet(id,false);
      const c=$("fcap"); if(c){c.scrollIntoView({block:"center",behavior:reduceMotion()?"auto":"smooth"});c.focus({preventScroll:true});}
      return;
    }
    const res=await mcSchedule(id,time,draft,nets);
    if(res&&res.err){setStatus(errMsg(res.err),true);return;}
    if(res&&res.tile){delete mcPick[id];const s=res.tile.sched||{};setStatus(res.warn||((s.draft?"Envoyé en brouillon dans Metricool":"Programmé dans Metricool")+" ("+netsLabel(s.nets)+") : "+longLabel(s.date)+" à "+hm(s.time)+" ✓"),!!res.warn);}
  });
  wireStk(t);
  on("stfb","change",e=>{stFbPick[id]=e.target.checked;});
  on("stgo","click",async()=>{
    const time=$("sttime")?$("sttime").value:"";
    if(!/^\d{2}:\d{2}$/.test(time)){setStatus("Choisis une heure de publication.",true);return;}
    const fb=!!($("stfb")&&$("stfb").checked), cur=tiles.find(x=>x.id===id); if(!cur)return;
    const paint=()=>{const b=$("stbox");if(b&&openId===id)b.outerHTML=stBoxHtml(tiles.find(x=>x.id===id)||cur);};
    stBusy={id,msg:"Envoi à Storrito…"}; paint();
    const r=await stRun(cur,time,fb,(i,n)=>{stBusy={id,msg:n>1?"Envoi à Storrito : écran "+(i+1)+" sur "+n+"…":"Envoi à Storrito…"};paint();});
    stBusy=null; delete stFbPick[id]; rerender();
    if(r.err){setStatus(stErr(r),true);return;}
    const s=(tiles.find(x=>x.id===id)||{}).sched||{};
    setStatus(r.warns.length?"Programmée sur Storrito, mais Storrito signale : "+r.warns.join(" ")+" Vérifie l'aperçu.":"Programmée sur Storrito (@"+s.user+") : "+longLabel(s.date)+" à "+hm(s.time)+" ✓",!!r.warns.length);
  });
  on("stcheck","click",async e=>{
    e.target.disabled=true;
    const res=await write(()=>api("tiles/"+id+"/storrito/status").catch(er=>({err:er})));
    if(res&&res.tile)putTile(res.tile);
    rerender();
    if(res&&res.err)setStatus(errMsg(res.err),true); else if(res)setStatus("État vérifié sur Storrito ✓");
  });
  on("stcancel","click",()=>{stAsk=true;fillSheet(id,false);});
  on("stno","click",()=>{stAsk=false;fillSheet(id,false);});
  on("styes","click",async()=>{
    stAsk=false; stBusy={id,msg:"Retrait de Storrito…"}; fillSheet(id,false);
    const res=await write(()=>api("tiles/"+id+"/unschedule").catch(e=>({err:e})));
    stBusy=null;
    if(res&&res.tile)putTile(res.tile);
    rerender();
    if(res&&res.err)setStatus(errMsg(res.err),true);
    else if(res)setStatus("Programmation annulée : retirée de Storrito.");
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
const viaSt=t=>isStory(t)&&!!ST;
const canBulk=t=>viaSt(t)?stCan(t):mcReady()&&mcCan(t);
function mcMonthBar(monthPosts){
  const b=$("calMc"), pnl=$("mcPanel"); if(!b||!pnl)return;
  const list=monthPosts.filter(canBulk);
  b.hidden=!list.length&&!mcRun;
  b.textContent="Programmer les validés ("+list.length+")";
  if(!pnl.hidden&&!mcRun)mcPanel(list);
}
function mcPanel(list){
  const pnl=$("mcPanel"), mn=monthName(calMonth).toLowerCase();
  if(!list.length){pnl.hidden=true;return;}
  const nocap=list.filter(mcNoCap), send=list.filter(t=>!mcNoCap(t)), mcSend=send.filter(t=>!viaSt(t)), stSend=send.filter(viaSt);
  const np=send.filter(t=>!isStory(t)).length, ns=send.length-np;
  const prev=$("mcAllTime")?$("mcAllTime").value:(MC&&MC.time)||(ST&&ST.time)||"18:00", prevDraft=!!($("mcAllDraft")&&$("mcAllDraft").checked);
  const pick=mcAllPick||(MC&&MC.pick&&MC.pick.post)||[], withStory=mcSend.some(isStory)&&MC_NETS.some(x=>!x.story);
  const where=mcSend.length&&stSend.length?` : les posts sur <b>${esc(MC.brand)}</b> (Metricool), les stories sur <b>@${esc(ST.user)}</b> (Storrito, avec leurs stickers)`:stSend.length?` sur <b>@${esc(ST.user)}</b> (Storrito, avec leurs stickers)`:` sur <b>${esc(MC.brand)}</b>`;
  const netsBox=MC_NETS.length>1&&mcSend.length?`<fieldset class="mcnets" id="mcAllNets"><legend>Réseaux</legend>${MC_NETS.map(x=>`<label class="check"><input type="checkbox" data-net="${esc(x.k)}"${pick.includes(x.k)?" checked":""}> ${esc(x.label)}</label>`).join("")}</fieldset>${withStory?`<p class="meta mcnote">Les stories partent sur Instagram et Facebook seulement.</p>`:""}`:"";
  const nl=nocap.length, nocapMsg=nl?`${nl===1?"1 post n'a pas de légende : il ne sera pas programmé":nl+" posts n'ont pas de légende : ils ne seront pas programmés"}. Ajoute ${nl===1?"sa":"leur"} légende dans ${nl===1?"sa":"leur"} fiche, puis relance.`:"";
  pnl.innerHTML=`<p style="margin:0">${send.length?`<b>${impCount(np,ns)}</b> à programmer en ${esc(mn)}${where} :`:`Rien à programmer en ${esc(mn)} pour l'instant.`}</p>
    <ul class="mclist">${list.map(t=>mcNoCap(t)?`<li class="nocap">${esc(label(t.date))} · ${esc(t.subject)} · <b>sans légende</b></li>`:`<li>${isStory(t)?'<span class="sb">Story</span>':""}${esc(label(t.date))} · ${esc(t.subject)}</li>`).join("")}</ul>
    ${nl?`<p class="mcerr" id="mcAllNoCap" role="alert">${nocapMsg}</p>`:""}
    ${netsBox}
    <div class="mcrow">${send.length?`<label class="mct">Heure <input type="time" id="mcAllTime" value="${esc(prev)}"></label>${mcSend.length?`<label class="check"><input type="checkbox" id="mcAllDraft"${prevDraft?" checked":""}> Brouillon${stSend.length?" (Metricool)":""}</label>`:""}
    <button class="btn sm" id="mcAllGo" type="button">Programmer ${impCount(np,ns)}</button>`:""}<button class="btn ghost sm" id="mcAllNo" type="button">${send.length?"Annuler":"Fermer"}</button></div>
    <p class="meta" id="mcAllMsg" style="margin:0"></p>`;
  pnl.hidden=false;
  $("mcAllNo").onclick=()=>{pnl.hidden=true;};
  if(!send.length)return;
  const allNets=()=>$("mcAllNets")?[...$("mcAllNets").querySelectorAll("input[data-net]:checked")].map(x=>x.dataset.net):null;
  if($("mcAllNets"))$("mcAllNets").onchange=()=>{mcAllPick=allNets();};
  $("mcAllGo").onclick=async()=>{
    const time=$("mcAllTime").value, draft=!!($("mcAllDraft")&&$("mcAllDraft").checked), nets=allNets();
    if(!/^\d{2}:\d{2}$/.test(time)){setStatus("Choisis une heure de publication.",true);return;}
    if(nets&&!nets.length){setStatus("Coche au moins un réseau.",true);return;}
    mcRun=true; $("mcAllGo").disabled=true; $("mcAllNo").disabled=true;
    let ok=0, okSt=0; const errs=nocap.map(t=>"« "+t.subject+" » : pas de légende"), warns=[];
    for(let i=0;i<send.length;i++){
      const t=send[i];
      if(viaSt(t)){
        const r=await stRun(t,time,ST.fb,(k,n)=>{$("mcAllMsg").textContent="Envoi à Storrito… "+(i+1)+" / "+send.length+(n>1?" (écran "+(k+1)+" sur "+n+")":"");});
        if(r.ok){okSt++;if(r.warns.length)warns.push("« "+t.subject+" » : Storrito signale : "+r.warns.join(" "));}
        else errs.push("« "+t.subject+" » : "+stErr(r));
        continue;
      }
      $("mcAllMsg").textContent="Envoi à Metricool… "+(i+1)+" / "+send.length;
      const res=await write(()=>api("tiles/"+t.id+"/schedule",{body:{time,draft,nets}}).catch(e=>({err:e})));
      if(res&&res.tile){putTile(res.tile);ok++;if(res.warn)warns.push("« "+t.subject+" » : "+res.warn.replace(/^Pas /,"pas "));}
      else errs.push("« "+t.subject+" » : "+(res&&res.err?errMsg(res.err):"échec"));
    }
    mcRun=false; mcAllPick=null; pnl.hidden=true; rerender();
    const done=[ok?ok+" programmé"+(ok>1?"s":"")+" dans Metricool":"",okSt?okSt+" stor"+(okSt>1?"ies programmées":"y programmée")+" sur Storrito":""].filter(Boolean).join(" et ");
    setStatus((done?done+" ✓":"Rien n'a été programmé.")+(errs.length?" "+errs.length+" non programmé"+(errs.length>1?"s":"")+" : "+errs.join(" · ").replace(/\.$/,"")+".":"")+(warns.length?" "+warns.join(" "):""),!!(errs.length||warns.length));
  };
}
if($("calMc"))$("calMc").onclick=()=>{
  const pnl=$("mcPanel");
  if(!pnl.hidden){pnl.hidden=true;return;}
  mcPanel([...feed(),...stories()].filter(t=>monthOf(t)===calMonth&&canBulk(t)).sort((a,b)=>String(a.date).localeCompare(String(b.date))));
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
    +`<span class="sfoot"><b>${esc(label(t.date))}</b><small>${esc(t.subject)}</small>${n?`<span class="sn">${n} écran${n>1?"s":""}${vids?" · "+vids+" vidéo"+(vids>1?"s":""):""}${stkCount(t)?" · "+stkCount(t)+" sticker"+(stkCount(t)>1?"s":""):""}</span>`:""}</span>`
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
    el.addEventListener("click",()=>openStoryCard(id));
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
// Évolution d'un chiffre par rapport au mois précédent qui a des chiffres.
function evo(v,p,pk){
  if(p===null||p===undefined||!pk)return{cls:"",txt:"Premier mois"};
  const pm=MONTHS_FULL[+pk.slice(5)-1];
  if(p===0)return{cls:v>0?"up":"",txt:(v>0?"▲ ":"")+"vs 0 en "+pm};
  const pct=(v-p)/p*100, r=Math.round(pct);
  if(Math.abs(pct)<0.5)return{cls:"",txt:"= stable vs "+pm};
  return{cls:pct>0?"up":"down",txt:(pct>0?"▲ +":"▼ −")+(Math.abs(r)||"<1")+" % vs "+pm};
}
const statKeys=()=>Object.keys(stats).sort().filter(k=>MK.some(m=>hasStat(k,m)));
function renderStats(){
  const el=$("stats"); if(!el)return;
  const withData=statKeys();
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
  h+=bilansHtml();
  h+='<div class="kpis">'+MK.filter(m=>hasStat(last,m)).map(m=>{
    const v=stats[last][m], p=prev&&hasStat(prev,m)?stats[prev][m]:null, d=evo(v,p,prev);
    return `<div class="kpi"><span class="v">${esc(num(v))}</span><span class="l">${esc(M[m].toLowerCase())}</span><span class="d${d.cls?" "+d.cls:""}">${esc(d.txt)}</span>${spark(withData.filter(k=>hasStat(k,m)).slice(-12).map(k=>stats[k][m]))}</div>`;
  }).join("")+'</div>';
  if(stats[last].note)h+=`<div class="note"><p class="eyebrow" style="margin:0">le mot de l'agence</p><p>${esc(stats[last].note)}</p></div>`;
  h+=`<div class="chartcard"><div class="mseg" role="group" aria-label="Indicateur affiché">${present.map(m=>`<button type="button" data-m="${m}" aria-pressed="${m===statMetric}">${esc(M[m])}</button>`).join("")}</div>
    <h3 id="chartTitle"></h3><p class="sub" id="chartSub"></p><div class="chart" id="chart" tabindex="0"></div>
    <div class="row" style="margin-top:8px"><button class="linkbtn" id="tblBtn" type="button" aria-expanded="${statTable}">${statTable?"Masquer le tableau":"Voir le tableau des chiffres"}</button></div>
    ${statTable?statsTable(withData,present):""}</div>`;
  el.innerHTML=h;
  el.querySelectorAll(".mseg [data-m]").forEach(b=>b.onclick=()=>{statMetric=b.dataset.m;el.querySelectorAll(".mseg [data-m]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));drawChart();});
  $("tblBtn").onclick=()=>{statTable=!statTable;renderStats();};
  el.querySelectorAll("[data-bilan]").forEach(b=>b.onclick=()=>openBilan(b.dataset.bilan));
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
// Ce qui est tapé dans le formulaire et pas encore enregistré : gardé si l'onglet se redessine.
let statDraft=null;
function formDraft(){
  if(statDraft&&statDraft.month===statMonth)return statDraft;
  const e=stats[statMonth]||{}, values={};
  MK.forEach(m=>{if(typeof e[m]==="number")values[m]=String(e[m]).replace(".",",");});
  return {month:statMonth,values,note:e.note||"",next:e.next||"",top:(Array.isArray(e.top)?e.top:[]).map(x=>({id:String(x.id),txt:String(x.txt||"")}))};
}
function readForm(){
  const d=formDraft(), values={};
  $$("#statPanel [data-metric]").forEach(i=>{if(i.value.trim()!=="")values[i.dataset.metric]=i.value;});
  const top=d.top.map(x=>{const i=root.querySelector(`#statPanel [data-toptxt="${x.id}"]`);return {id:x.id,txt:i?i.value:x.txt};});
  return {month:statMonth,values,note:$("sNote")?$("sNote").value:d.note,next:$("sNext")?$("sNext").value:d.next,top};
}
const byDate=(a,b)=>String(a.date).localeCompare(String(b.date))||a.pos-b.pos;
function topPicker(d){
  const list=posts().filter(t=>monthOf(t)===statMonth).sort(byDate), sel=d.top.map(x=>x.id), max=sel.length>=3;
  let h=list.length?`<div class="tpick" role="group" aria-labelledby="sTopLab">${list.map(t=>{
    const i=sel.indexOf(String(t.id)), on=i>=0, img=thumbUrl(t.media);
    return `<button type="button" class="tp${on?" on":""}" data-top="${t.id}" aria-pressed="${on}"${!on&&max?" disabled":""} title="${esc(t.subject)} · ${esc(label(t.date))}" aria-label="${esc(t.subject)}, ${esc(label(t.date))}">${img?`<img alt="" src="${esc(img)}" loading="lazy" decoding="async">`:`<span class="ni">${esc(t.subject)}</span>`}${on?`<b>${i+1}</b>`:""}</button>`;}).join("")}</div>`
    :'<p class="hint">Aucun post dans l\'espace pour ce mois-là.</p>';
  if(d.top.length)h+=`<ol class="tsel">${d.top.map((x,i)=>{const t=tiles.find(y=>String(y.id)===x.id), name=t?t.subject:"Post supprimé";
    return `<li><span class="n">${i+1}</span><span class="s"><b>${esc(name)}</b>${t?`<small>${esc(label(t.date))}</small>`:""}</span><input type="text" data-toptxt="${x.id}" maxlength="120" placeholder="Ce qui a marché : le format, le sujet, l'heure…" value="${esc(x.txt)}" aria-label="Ce qui a marché pour ${esc(name)}"><button class="x" type="button" data-untop="${x.id}" aria-label="Retirer ${esc(name)} de la une">×</button></li>`;}).join("")}</ol>`;
  else if(list.length)h+='<p class="hint">Clique sur un visuel pour le mettre à la une du bilan.</p>';
  return h;
}
function statsForm(){
  if(!statMonth)statMonth=addMonths(thisMonth,-1);
  const d=formDraft();
  return `<details class="panel" id="statPanel"${panelOpen?" open":""}><summary>Saisir les chiffres d'un mois</summary><div class="in">
    <div class="row"><div class="field" style="flex:0 0 200px"><label for="sMonth">Mois</label><input id="sMonth" type="month" value="${statMonth}"></div>
      <p class="hint" style="flex:1 1 260px">Relève les chiffres dans Instagram (Tableau de bord professionnel → Statistiques) ou Meta Business Suite, sur le mois complet.</p></div>
    <div class="mgrid">${MK.map(m=>`<div class="field"><label for="s-${m}">${esc(M[m])}</label><input id="s-${m}" data-metric="${m}" type="text" inputmode="decimal" placeholder="—" value="${esc(d.values[m]||"")}"></div>`).join("")}</div>
    <div class="field"><label for="sNote">Le mot de l'agence (visible par le client)</label><textarea id="sNote" placeholder="Ce qu'on retient du mois : le post qui a le mieux marché, ce qu'on ajuste le mois prochain…">${esc(d.note)}</textarea></div>
    <div class="field"><label for="sNext">Le mois prochain (dans le bilan)</label><textarea id="sNext" placeholder="Ce qu'on prévoit : les temps forts, les formats qu'on va tester…">${esc(d.next)}</textarea></div>
    <div class="field"><span class="lab" id="sTopLab">Posts à la une (3 maximum, dans le bilan)</span>${topPicker(d)}</div>
    <div class="row"><button class="btn" id="sSave" type="button">Enregistrer le mois</button>${stats[statMonth]?'<button class="btn danger sm" id="sDel" type="button">Supprimer ce mois</button>':""}<span class="meta" id="sMeta"></span></div>
  </div></details>`;
}
function wireStatsForm(){
  const p=$("statPanel"); if(!p)return;
  p.addEventListener("toggle",()=>{panelOpen=p.open;});
  p.addEventListener("input",e=>{if(e.target.id!=="sMonth")statDraft=readForm();});
  $("sMonth").addEventListener("change",e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){statMonth=e.target.value;statDraft=null;renderStats();$("sMonth")?.focus();}});
  p.querySelectorAll("[data-top]").forEach(b=>b.onclick=()=>{
    const d=readForm(), id=b.dataset.top, i=d.top.findIndex(x=>x.id===id);
    if(i>=0)d.top.splice(i,1); else if(d.top.length<3)d.top.push({id,txt:""});
    statDraft=d; renderStats();
    const f=root.querySelector(i>=0?`#statPanel [data-top="${id}"]`:`#statPanel [data-toptxt="${id}"]`); if(f)f.focus();
  });
  p.querySelectorAll("[data-untop]").forEach(b=>b.onclick=()=>{
    const d=readForm(); d.top=d.top.filter(x=>x.id!==b.dataset.untop); statDraft=d; renderStats();
  });
  $("sSave").onclick=async()=>{
    const values={}; let bad=false;
    $$("#statPanel [data-metric]").forEach(i=>{
      const v=i.value.replace(/[\s  ]/g,"").replace(",",".");
      if(v==="")return; if(!/^-?\d+(\.\d+)?$/.test(v)){bad=true;i.style.borderColor="var(--err)";return;}
      i.style.borderColor=""; values[i.dataset.metric]=v;
    });
    if(bad){$("sMeta").textContent="Un chiffre n'est pas lisible : utilise seulement des nombres (ex. 1 250 ou 3,5).";return;}
    $("sSave").disabled=true;
    const f=readForm();
    const res=await write(()=>api("feeds/"+ID+"/stats",{body:{month:statMonth,values,note:f.note,next:f.next,top:f.top}}));
    if(res&&res.stats){stats=obj(res.stats);statDraft=null;renderStats();setStatus(monthName(statMonth)+" enregistré.");}
    else if($("sSave"))$("sSave").disabled=false;
  };
  const del=$("sDel");
  if(del)del.onclick=async()=>{
    if(del.dataset.armed!=="1"){del.dataset.armed="1";del.textContent="Confirmer la suppression";return;}
    const res=await write(()=>api("feeds/"+ID+"/stats",{body:{month:statMonth,delete:true}}));
    if(res&&res.stats){stats=obj(res.stats);statDraft=null;renderStats();setStatus(monthName(statMonth)+" supprimé.");}
  };
}

/* ---------- bilan du mois : pages à feuilleter, PDF, PowerPoint, publication ---------- */
// Le client voit les bilans publiés ; l'agence voit tous les mois saisis, publiés ou en brouillon.
const isPub=k=>!!(stats[k]&&stats[k].pub&&stats[k].pub.at);
const bilanMonths=()=>statKeys().filter(k=>canManage||isPub(k));
const monthWord=k=>(MONTHS_FULL[+k.slice(5)-1]||"")+" "+k.slice(0,4); // « novembre 2026 »
const cap1=s=>s?s[0].toUpperCase()+s.slice(1):s;
function bilansHtml(){
  const ks=bilanMonths().reverse();
  if(!ks.length)return"";
  return `<section class="bilans" aria-labelledby="blTitle"><div class="bl-head"><h3 id="blTitle">Bilans <em>du mois</em></h3><p class="hint">${canManage?"Ouvre un mois pour voir son bilan, le télécharger en PDF ou en PowerPoint, et le publier pour le client.":"Le bilan de chaque mois, à feuilleter ou à télécharger en PDF."}</p></div>
    <ul class="bl-list">${ks.map(k=>`<li><button class="bl" type="button" data-bilan="${k}"><span class="m">${esc(monthName(k))}</span>${canManage?`<span class="st${isPub(k)?" on":""}">${isPub(k)?"Publié":"Brouillon"}</span>`:'<span class="st">Voir</span>'}</button></li>`).join("")}</ul></section>`;
}
function bilanData(k){
  const keys=statKeys(), i=keys.indexOf(k), e=stats[k]||{}, prev=i>0?keys[i-1]:null;
  const kpis=MK.filter(m=>hasStat(k,m)).map(m=>{const v=e[m], p=prev&&hasStat(prev,m)?stats[prev][m]:null;return Object.assign({m,label:M[m],v},evo(v,p,prev));});
  const win=keys.filter(x=>x<=k&&x>addMonths(k,-12));
  const series=MK.map(m=>({m,label:M[m],pts:win.filter(x=>hasStat(x,m)).map(x=>({k:x,v:stats[x][m]}))})).filter(s=>s.pts.length>1&&s.pts[s.pts.length-1].k===k).slice(0,4);
  const list=posts().filter(t=>monthOf(t)===k).sort(byDate);
  const fmt={carousel:0,reel:0,single:0}; list.forEach(t=>{const f=formatOf(t);if(f in fmt)fmt[f]++;});
  const sdays=new Set(stories().filter(t=>monthOf(t)===k).map(t=>t.date)).size;
  const top=(Array.isArray(e.top)?e.top:[]).map(x=>({t:tiles.find(y=>String(y.id)===String(x.id)),txt:String(x.txt||"")})).filter(x=>x.t);
  return {k,e,prev,kpis,series,list,fmt,sdays,top,note:String(e.note||"").trim(),next:String(e.next||"").trim(),pub:e.pub&&e.pub.at?e.pub:null};
}
// Les pages du bilan, dans l'ordre : la même liste sert à l'écran, au PDF et au PowerPoint.
function bilanPlan(d){
  return ["cover","kpis",d.series.length&&"evo",(d.list.length||d.sdays)&&"pubs",d.top.length&&"top",(d.note||d.next)&&"words"].filter(Boolean);
}
const WORDS_TITLE=d=>d.note&&d.next?["Ce qu'on retient,","et la suite"]:d.note?["Le mot","de l'agence"]:["Et le mois","prochain"];
const PLUR={carousel:["carrousel","carrousels"],reel:["reel","reels"],single:["post simple","posts simples"]};
function pubCounts(d){
  const c=[];
  if(d.list.length)c.push([d.list.length,d.list.length>1?"posts au programme":"post au programme"]);
  Object.keys(PLUR).forEach(f=>{if(d.fmt[f])c.push([d.fmt[f],PLUR[f][d.fmt[f]>1?1:0]]);});
  if(d.sdays)c.push([d.sdays,d.sdays>1?"jours de stories":"jour de stories"]);
  return c;
}
const idxOf=k=>{const [y,m]=k.split("-").map(Number);return y*12+m-1;};
function miniChart(s){
  const W=420,H=150,L=44,R=60,T=10,B=24, pts=s.pts, i0=idxOf(pts[0].k), i1=idxOf(pts[pts.length-1].k);
  const vals=pts.map(p=>p.v), vmin=Math.min(...vals), vmax=Math.max(...vals);
  const zero=vmin>=0&&(vmax-vmin)>vmax*0.5;
  let lo=zero?0:vmin-(vmax-vmin||Math.abs(vmax)||1)*0.15; if(vmin>=0&&lo<0)lo=0;
  const ticks=niceTicks(lo,vmax,3), y0=ticks[0], y1=ticks[ticks.length-1];
  const X=i=>L+(i-i0)/(i1-i0||1)*(W-L-R), Y=v=>T+(1-(v-y0)/(y1-y0||1))*(H-T-B);
  const line=pts.map((p,j)=>(j?"L":"M")+X(idxOf(p.k)).toFixed(1)+" "+Y(p.v).toFixed(1)).join(" ");
  const area=y0===0?line+` L${X(i1).toFixed(1)} ${Y(0).toFixed(1)} L${X(i0).toFixed(1)} ${Y(0).toFixed(1)} Z`:"";
  const step=pts.length>8?3:pts.length>5?2:1, last=pts.length-1;
  const xl=pts.map((p,j)=>(j===last||(j%step===0&&last-j>=step))?`<text x="${X(idxOf(p.k)).toFixed(1)}" y="${H-6}" text-anchor="middle">${esc(MONTHS[idxOf(p.k)%12])}</text>`:"").join("");
  const grid=ticks.map(t=>`<line x1="${L}" x2="${W-R}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" class="g"/><text x="${L-7}" y="${Y(t).toFixed(1)}" text-anchor="end" dominant-baseline="middle">${esc(axisNum(t))}</text>`).join("");
  const lp=pts[last], lx=X(idxOf(lp.k)), ly=Y(lp.v);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(s.label+" : "+pts.map(p=>monthName(p.k)+" "+full(p.v)).join(", "))}">${grid}${xl}${area?`<path d="${area}" class="a"/>`:""}<path d="${line}" class="l"/><circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4" class="p"/><text class="e" x="${(lx+9).toFixed(1)}" y="${ly.toFixed(1)}" dominant-baseline="middle">${esc(num(lp.v))}</text></svg>`;
}
const FMTICON=t=>{const f=formatOf(t);return f==="reel"||f==="carousel"?`<i class="f">${SVG[f]}</i>`:"";};
function bilanSlides(d){
  const name=BOOT.feedName||"", mw=monthWord(d.k), plan=bilanPlan(d), n=plan.length;
  const head=(eye,a,b,sub)=>`<header class="s-top"><p class="s-eye">${esc(eye)}</p><h3 class="s-h">${esc(a)} <em>${esc(b)}</em></h3>${sub?`<p class="s-sub">${esc(sub)}</p>`:""}</header>`;
  const pic=(t,cls)=>{const u=thumbUrl(t.media);return u?`<img src="${esc(u)}" alt="" decoding="async">`:`<span class="ni">${esc(t.subject)}</span>`;};
  const page={
    cover:()=>`${BOOT.logo?`<img class="s-logo" src="${esc(BOOT.logo)}" alt="${esc(AGENCY)}">`:`<p class="s-brand">${esc(AGENCY)}</p>`}<div class="s-cv"><p class="s-eye">Bilan du mois</p><h2 class="s-big">${esc(cap1(MONTHS_FULL[+d.k.slice(5)-1]))} <em>${esc(d.k.slice(0,4))}</em></h2><p class="s-client">${esc(name)}</p></div><p class="s-by">Préparé par ${esc(AGENCY)}${d.pub?" · publié le "+esc(dayLong(d.pub.at)):""}</p>`,
    kpis:()=>head("Les chiffres","Le mois","en chiffres",d.prev?"Comparés à "+monthName(d.prev).toLowerCase()+".":"Premier mois suivi : les comparaisons arrivent le mois prochain.")
      +`<div class="s-kpis" style="--c:${Math.min(4,d.kpis.length)}">${d.kpis.map(x=>`<div class="s-kpi"><b>${esc(num(x.v))}</b><span class="l">${esc(x.label.toLowerCase())}</span><span class="d${x.cls?" "+x.cls:""}">${esc(x.txt)}</span></div>`).join("")}</div>`,
    evo:()=>{const a=d.series.map(s=>s.pts[0].k).sort()[0], c=d.series.length;
      return head("L'évolution","Mois après","mois","De "+monthName(a).toLowerCase()+" à "+monthName(d.k).toLowerCase()+".")
      +`<div class="s-charts" style="--c:${c===3?3:Math.min(2,c)}">${d.series.map(s=>`<figure class="s-chart"><figcaption>${esc(s.label)}</figcaption>${miniChart(s)}</figure>`).join("")}</div>`;},
    pubs:()=>{const L=d.list, more=L.length>12, shown=more?L.slice(0,11):L;
      return head("Les publications","Le mois","en publications","")
      +`<div class="s-pubwrap${L.length?"":" solo"}"><ul class="s-counts">${pubCounts(d).map(([v,w])=>`<li><b>${v}</b> ${esc(w)}</li>`).join("")}</ul>`
      +(L.length?`<div class="s-thumbs" style="--c:${L.length>4?6:4}">${shown.map(t=>`<figure class="s-th">${pic(t)}${FMTICON(t)}<figcaption>${esc(label(t.date))}</figcaption></figure>`).join("")}${more?`<figure class="s-th more"><span>+${L.length-11}</span></figure>`:""}</div>`:"")+`</div>`;},
    top:()=>head("À la une","Ce qui a","marché","")
      +`<div class="s-tops" style="--c:${d.top.length}">${d.top.map((x,i)=>`<article class="s-tp"><div class="im">${pic(x.t)}<span class="rk">${pad(i+1)}</span></div><h4>${esc(x.t.subject)}</h4><p class="dt">${esc(longLabel(x.t.date))}${FMT[formatOf(x.t)]?" · "+esc(FMT[formatOf(x.t)]):""}</p>${x.txt?`<p class="why">${esc(x.txt)}</p>`:""}</article>`).join("")}</div>`,
    words:()=>{const [a,b]=WORDS_TITLE(d);
      return head("Et maintenant",a,b,"")+`<div class="s-cols${d.note&&d.next?"":" one"}">${d.note?`<div class="s-card blue"><p class="s-eye">Ce qu'on retient</p><div class="fit">${esc(d.note)}</div></div>`:""}${d.next?`<div class="s-card"><p class="s-eye">Le mois prochain</p><div class="fit">${esc(d.next)}</div></div>`:""}</div>`;}
  };
  return plan.map((p,i)=>`<section class="slide sl-${p}" aria-label="Page ${i+1} sur ${n}">${page[p]()}${i?`<footer class="s-foot"><span>${esc(name)} · Bilan de ${esc(mw)}</span><span>${esc(AGENCY)} · ${i+1}/${n}</span></footer>`:""}</section>`).join("");
}
// Un texte long réduit sa taille pour tenir dans sa page (au format présentation seulement).
function fitText(scope){
  if(!scope)return;
  scope.querySelectorAll(".fit").forEach(el=>{el.style.fontSize="";let k=1;while(el.scrollHeight>el.clientHeight+1&&k>0.6){k-=0.05;el.style.fontSize=k.toFixed(2)+"em";}});
}

let bilanKey=null, bilanSig="", bNotify=true, bCopy=false;
function openBilan(k){
  if(!bilanMonths().includes(k))return;
  bilanKey=k; bilanSig="";
  const dlg=$("bilanDlg"); renderBilan(true);
  if(!dlg.open)dlg.showModal();
  dlg.scrollTop=0; fitText($("deck"));
}
function bilanHead(d){
  const p=d.pub;
  let h=`<div class="b-head"><div><p class="eyebrow">bilan du mois · ${esc(BOOT.feedName||"")}</p><h2 id="bilanTitle">Bilan de <em>${esc(monthWord(d.k))}</em></h2></div>
    <div class="b-tools"><button class="btn" id="bPdf" type="button">Télécharger en PDF</button>${canManage?'<button class="btn ghost" id="bPptx" type="button">Exporter en PowerPoint</button>':""}</div></div>`;
  if(!canManage)return h+(p?`<p class="b-when">Mis en ligne le ${esc(dayLong(p.at))} par ${esc(AGENCY)}.</p>`:"");
  const edit='<button class="linkbtn" id="bEdit" type="button">Modifier ce mois</button>';
  if(!p)return h+`<div class="b-pub"><p><span class="tag">Brouillon</span> Le client ne voit pas encore ce bilan.</p><div class="b-act"><label class="ck"><input type="checkbox" id="bNotify"${bNotify?" checked":""}> Prévenir le client par e-mail</label><label class="ck"><input type="checkbox" id="bCopy"${bCopy?" checked":""}> M'envoyer une copie</label><button class="btn vert sm" id="bPublish" type="button">Publier le bilan</button>${edit}</div></div>`;
  const sent=p.sent?`E-mail envoyé à ${p.sent} personne${p.sent>1?"s":""} le ${esc(when(p.mail))}.`:"Aucun e-mail envoyé.";
  return h+`<div class="b-pub on"><p><span class="tag on">Publié</span> le ${esc(dayLong(p.at))}${p.by?" par "+esc(p.by):""}. ${sent}</p><div class="b-act"><label class="ck"><input type="checkbox" id="bCopy"${bCopy?" checked":""}> M'envoyer une copie</label><button class="btn ghost sm" id="bResend" type="button">${p.sent?"Renvoyer l'e-mail":"Envoyer l'e-mail au client"}</button><button class="btn danger sm" id="bUnpub" type="button">Retirer la publication</button>${edit}</div></div>`;
}
function renderBilan(force){
  const dlg=$("bilanDlg"); if(!dlg||!bilanKey)return;
  if(!bilanMonths().includes(bilanKey)){if(dlg.open)dlg.close();return;}
  const d=bilanData(bilanKey);
  const sig=JSON.stringify([d.e,d.prev&&stats[d.prev],d.series,d.list.map(t=>[t.id,t.date,t.subject,thumbUrl(t.media),formatOf(t)]),d.sdays,d.top.map(x=>[x.t.id,x.t.date,x.t.subject,thumbUrl(x.t.media)])]);
  if(!force&&sig===bilanSig)return;
  bilanSig=sig;
  const y=dlg.scrollTop;
  $("bilan").innerHTML=bilanHead(d)+`<div class="deck" id="deck">${bilanSlides(d)}</div>`;
  wireBilan(d);
  dlg.scrollTop=y;
  if(dlg.open)fitText($("deck"));
}
function wireBilan(d){
  $("bPdf").onclick=()=>printBilan(d);
  const pp=$("bPptx"); if(pp)pp.onclick=()=>pptxBilan(d,pp);
  const n=$("bNotify"); if(n)n.onchange=()=>{bNotify=n.checked;disarm();};
  const c=$("bCopy"); if(c)c.onchange=()=>{bCopy=c.checked;};
  const ed=$("bEdit"); if(ed)ed.onclick=()=>{
    $("bilanDlg").close(); statMonth=d.k; statDraft=null; panelOpen=true; renderStats();
    const p=$("statPanel"); if(p){p.scrollIntoView({block:"start",behavior:reduceMotion()?"auto":"smooth"});const f=p.querySelector("[data-metric]");if(f)f.focus({preventScroll:true});}
  };
  // Publier, renvoyer, retirer : un second clic confirme.
  const arm=(b,txt,kind)=>{if(b)b.onclick=()=>{if(b.dataset.armed!=="1"){disarm();b.dataset.armed="1";b.dataset.label=b.textContent;b.textContent=typeof txt==="function"?txt():txt;return;}publishBilan(kind);};};
  arm($("bPublish"),()=>bNotify?"Confirmer : publier et prévenir":"Confirmer la publication","pub");
  arm($("bResend"),"Confirmer l'envoi","resend");
  arm($("bUnpub"),"Confirmer le retrait","unpub");
}
function disarm(){$$("#bilan [data-armed='1']").forEach(b=>{b.dataset.armed="";b.textContent=b.dataset.label||b.textContent;});}
async function publishBilan(kind){
  const k=bilanKey, body={month:k};
  if(kind==="unpub")body.unpublish=true; else{body.notify=kind==="resend"||bNotify;body.copy=bCopy;}
  $$("#bilan .b-act button").forEach(x=>x.disabled=true);
  const res=await write(()=>api("feeds/"+ID+"/stats/publish",{body}));
  if(!res||!res.stats){renderBilan(true);return;}
  stats=obj(res.stats); renderStats(); renderBilan(true);
  if(kind==="unpub")return setStatus("Bilan de "+monthWord(k)+" retiré : le client ne le voit plus.");
  const sent=res.sent||0;
  let m=kind==="pub"?"Bilan publié ✓ ":"";
  if(body.notify&&sent)m+="E-mail envoyé à "+sent+" personne"+(sent>1?"s":"")+". ";
  else if(!body.notify)m+="Le client le voit dans son espace. ";
  if(res.warn)m+=res.warn;
  setStatus(m.trim(),!!res.warn);
}
// La fenêtre du bilan n'existe que si l'onglet Statistiques est activé pour cet espace.
if($("bilanDlg")){
  $("bilanClose").onclick=()=>$("bilanDlg").close();
  $("bilanDlg").addEventListener("click",e=>{if(e.target===$("bilanDlg"))$("bilanDlg").close();});
}
window.addEventListener("resize",()=>{clearTimeout(resizeT);resizeT=setTimeout(()=>{if($("bilanDlg")&&$("bilanDlg").open)fitText($("deck"));if(current==="stats")drawChart();},150);});

/* PDF : une page par diapositive, au format 16:9, dans une fenêtre à part que le navigateur imprime ou enregistre en PDF. */
const fileBase=d=>("Bilan "+monthWord(d.k)+" "+(BOOT.feedName||"")).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^\w]+/g,"-").replace(/^-+|-+$/g,"");
function bilanDoc(d){
  const st=(root.querySelector("style")||{}).textContent||"";
  const vars=(((st.match(/:host\{([\s\S]*?)\}/)||[])[1]||"").match(/--[\w-]+:[^;]+/g)||[]).join(";");
  const a=st.indexOf("/* bilan:start */"), b=st.indexOf("/* bilan:end */");
  const F=String(BOOT.assets||"")+"fonts/", title="Bilan "+monthWord(d.k)+" - "+(BOOT.feedName||"");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
@font-face{font-family:"FC Inter Tight";font-style:normal;font-weight:100 900;src:url("${F}inter-tight.woff2") format("woff2")}
@font-face{font-family:"FC Instrument Serif";font-style:italic;font-weight:400;src:url("${F}instrument-serif-italic.woff2") format("woff2")}
@font-face{font-family:"FC JetBrains Mono";font-style:normal;font-weight:400;src:url("${F}jetbrains-mono.woff2") format("woff2")}
:root{${vars}}
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;background:#DCD9D0;color:var(--ink);font:16px/1.5 var(--sans);-webkit-font-smoothing:antialiased;-webkit-print-color-adjust:exact;print-color-adjust:exact}
${a>=0&&b>a?st.slice(a,b):""}
.pbar{position:sticky;top:0;z-index:5;display:flex;gap:10px 18px;align-items:center;justify-content:center;flex-wrap:wrap;padding:12px 16px;background:var(--ink);color:var(--bg);font:14px/1.3 var(--sans)}
.pbar button{font:12px/1 var(--mono);text-transform:uppercase;letter-spacing:.07em;padding:12px 18px;border-radius:999px;border:0;background:var(--bg);color:var(--ink);cursor:pointer}
.print .deck{width:297mm;margin:0 auto;padding:10mm 0;gap:10mm}
.print .slide{width:297mm;height:167mm;font-size:3.7125mm;aspect-ratio:auto;border-radius:0;border:0;box-shadow:0 10px 30px -12px rgba(0,0,0,.3)}
@page{size:297mm 167.0625mm;margin:0}
@media print{html,body{background:none}.pbar{display:none}.print .deck{padding:0;gap:0;margin:0}.print .slide{box-shadow:none;break-inside:avoid}.print .slide:not(:last-child){break-after:page}}
</style></head><body class="print"><div class="pbar"><span>Choisissez « Enregistrer au format PDF » comme imprimante.</span><button type="button" id="pp">Enregistrer en PDF</button></div><div class="deck">${bilanSlides(d)}</div></body></html>`;
}
function printBilan(d){
  const w=window.open("","_blank");
  if(!w){setStatus("Le navigateur a bloqué la fenêtre du PDF : autorisez les fenêtres pour ce site, puis recommencez.",true);return;}
  const doc=w.document; doc.open(); doc.write(bilanDoc(d)); doc.close();
  const go=()=>{try{w.focus();w.print();}catch(e){}};
  doc.getElementById("pp").addEventListener("click",go);
  void doc.body.offsetHeight;
  const fonts=doc.fonts?Promise.all(['700 16px "FC Inter Tight"','italic 16px "FC Instrument Serif"','16px "FC JetBrains Mono"'].map(f=>doc.fonts.load(f).catch(()=>{}))):Promise.resolve();
  const imgs=[...doc.images].map(i=>i.complete?null:new Promise(r=>{i.addEventListener("load",r);i.addEventListener("error",r);})).filter(Boolean);
  Promise.race([Promise.all([fonts,...imgs]),new Promise(r=>setTimeout(r,8000))]).then(()=>{fitText(doc.querySelector(".deck"));w.__ready=true;setTimeout(go,200);});
}

/* PowerPoint : PptxGenJS (licence MIT), chargé seulement quand l'agence exporte. Les courbes restent modifiables. */
let pptxLib=null;
function loadPptx(){
  if(window.PptxGenJS)return Promise.resolve(window.PptxGenJS);
  if(!pptxLib)pptxLib=new Promise((res,rej)=>{
    const s=document.createElement("script"); s.src=String(BOOT.assets||"")+"vendor/pptxgen.bundle.js?ver="+encodeURIComponent(BOOT.ver||"");
    s.onload=()=>window.PptxGenJS?res(window.PptxGenJS):rej(new Error("pptx"));
    s.onerror=()=>{pptxLib=null;rej(new Error("pptx"));};
    document.head.appendChild(s);
  });
  return pptxLib;
}
// Une image du site recadrée (ratio largeur/hauteur) et réduite, pour la glisser dans le fichier.
function imgData(url,ratio,logo){
  return new Promise(res=>{
    if(!url)return res(null);
    const im=new Image();
    im.onload=()=>{try{
      let sw=im.naturalWidth, sh=im.naturalHeight, sx=0, sy=0; if(!sw||!sh)return res(null);
      if(ratio){if(sw/sh>ratio){const nw=sh*ratio;sx=(sw-nw)/2;sw=nw;}else{const nh=sw/ratio;sy=(sh-nh)/2;sh=nh;}}
      const k=Math.min(1,(logo?700:900)/Math.max(sw,sh)), W=Math.max(1,Math.round(sw*k)), H=Math.max(1,Math.round(sh*k));
      const c=document.createElement("canvas"); c.width=W; c.height=H; const x=c.getContext("2d");
      if(logo)x.filter="brightness(0)"; else{x.fillStyle="#ECE9E0";x.fillRect(0,0,W,H);}
      x.drawImage(im,sx,sy,sw,sh,0,0,W,H);
      res({data:c.toDataURL(logo?"image/png":"image/jpeg",.86),w:W,h:H});
    }catch(e){res(null);}};
    im.onerror=()=>res(null);
    im.src=url;
  });
}
async function pptxBilan(d,btn){
  const lab=btn.textContent; btn.disabled=true; btn.textContent="Préparation…";
  try{
    const [P,imgs]=await Promise.all([loadPptx(),(async()=>{
      const want=[];
      if(BOOT.logo)want.push(["logo",BOOT.logo,null,true]);
      d.list.slice(0,12).forEach(t=>want.push(["l"+t.id,thumbUrl(t.media),3/4]));
      d.top.forEach(x=>want.push(["t"+x.t.id,thumbUrl(x.t.media),1]));
      const out={}; (await Promise.all(want.map(w=>imgData(w[1],w[2],w[3])))).forEach((r,i)=>{out[want[i][0]]=r;});
      return out;
    })()]);
    const p=new P(); p.layout="LAYOUT_WIDE"; p.author=AGENCY; p.company=AGENCY; p.title="Bilan "+monthWord(d.k)+" - "+(BOOT.feedName||"");
    const INK="141414",MUTED="5E5B54",BG="F5F3EC",PAPER="FFFFFF",BLUE="D5DCEF",COBALT="2E44B5",LINE="DDDAD1",SOFT="ECE9E0";
    const SANS="Inter Tight",SERIF="Instrument Serif",MONO="JetBrains Mono";
    const name=BOOT.feedName||"", mw=monthWord(d.k), plan=bilanPlan(d), n=plan.length;
    const T=(s,text,o)=>s.addText(text,Object.assign({margin:0,valign:"top",color:INK,fontFace:SANS},o));
    const card=(s,x,y,w,h,fill)=>s.addShape(p.ShapeType.roundRect,{x,y,w,h,rectRadius:.14,fill:{color:fill||PAPER},line:{color:fill&&fill!==PAPER?fill:LINE,width:.75}});
    const eye=(s,t,x,y,w,o)=>T(s,t.toUpperCase(),Object.assign({x,y,w:w||12,h:.3,fontFace:MONO,fontSize:11,charSpacing:1},o));
    const head=(s,e,a,b,sub)=>{eye(s,e,.6,.5);T(s,[{text:a+" ",options:{bold:true}},{text:b,options:{fontFace:SERIF,italic:true}}],{x:.6,y:.82,w:12.1,h:.75,fontSize:36});if(sub)T(s,sub,{x:.6,y:1.6,w:12,h:.35,fontSize:14,color:MUTED});};
    const img=(s,key,x,y,w,h,fallback)=>{const r=imgs[key];if(r)s.addImage({data:r.data,x,y,w,h,rounding:false});else{s.addShape(p.ShapeType.rect,{x,y,w,h,fill:{color:SOFT},line:{color:SOFT}});T(s,fallback||"",{x:x+.08,y:y+h-.6,w:w-.16,h:.52,fontSize:9,color:MUTED,valign:"bottom"});}};
    const textSize=len=>len>1400?10:len>900?11:len>600?12:len>350?13.5:15;
    const build={
      cover:s=>{
        s.background={color:BLUE};
        const lg=imgs.logo; if(lg){const h=.45, w=Math.min(3,h*lg.w/lg.h);s.addImage({data:lg.data,x:.6,y:.55,w,h});}else T(s,AGENCY,{x:.6,y:.55,w:8,h:.45,fontSize:21,bold:true,charSpacing:-.5});
        eye(s,"Bilan du mois",.6,2.45);
        T(s,[{text:cap1(MONTHS_FULL[+d.k.slice(5)-1])+" ",options:{bold:true}},{text:d.k.slice(0,4),options:{fontFace:SERIF,italic:true}}],{x:.6,y:2.8,w:12.2,h:1.6,fontSize:100,charSpacing:-4});
        T(s,name,{x:.6,y:4.55,w:12,h:.55,fontSize:26,bold:true});
        eye(s,"Préparé par "+AGENCY+(d.pub?" · publié le "+dayLong(d.pub.at):""),.6,6.6);
      },
      kpis:s=>{
        head(s,"Les chiffres","Le mois","en chiffres",d.prev?"Comparés à "+monthName(d.prev).toLowerCase()+".":"Premier mois suivi : les comparaisons arrivent le mois prochain.");
        const c=Math.min(4,d.kpis.length), g=.25, w=(12.13-(c-1)*g)/c, h=2.1;
        d.kpis.forEach((k,i)=>{const x=.6+(i%c)*(w+g), y=2.25+Math.floor(i/c)*(h+g);
          card(s,x,y,w,h);
          T(s,num(k.v),{x:x+.25,y:y+.25,w:w-.5,h:.8,fontSize:40,bold:true,charSpacing:-1.5});
          T(s,k.label.toLowerCase(),{x:x+.25,y:y+1.08,w:w-.5,h:.42,fontSize:18,fontFace:SERIF,italic:true});
          T(s,k.txt.toUpperCase(),{x:x+.25,y:y+1.55,w:w-.5,h:.3,fontSize:9.5,fontFace:MONO,color:k.cls==="up"?"355E2B":k.cls==="down"?"9A4324":MUTED});
        });
      },
      evo:s=>{
        const a=d.series.map(x=>x.pts[0].k).sort()[0], c=d.series.length, cols=c===3?3:Math.min(2,c), rows=Math.ceil(c/cols), g=.25;
        head(s,"L'évolution","Mois après","mois","De "+monthName(a).toLowerCase()+" à "+monthName(d.k).toLowerCase()+".");
        const w=(12.13-(cols-1)*g)/cols, h=(4.55-(rows-1)*g)/rows;
        d.series.forEach((sr,i)=>{const x=.6+(i%cols)*(w+g), y=2.2+Math.floor(i/cols)*(h+g);
          card(s,x,y,w,h);
          T(s,sr.label.toUpperCase(),{x:x+.25,y:y+.2,w:w-1.9,h:.3,fontSize:10,fontFace:MONO,color:MUTED});
          T(s,num(sr.pts[sr.pts.length-1].v),{x:x+w-1.75,y:y+.13,w:1.5,h:.4,fontSize:18,bold:true,align:"right"});
          const vals=sr.pts.map(q=>q.v), lo=Math.min(...vals), hi=Math.max(...vals), zero=lo>=0&&(hi-lo)>hi*0.5;
          let l0=zero?0:lo-(hi-lo||Math.abs(hi)||1)*0.15; if(lo>=0&&l0<0)l0=0;
          const tk=niceTicks(l0,hi,3);
          s.addChart(p.ChartType.line,[{name:sr.label,labels:sr.pts.map(q=>MONTHS[idxOf(q.k)%12]),values:vals}],{
            x:x+.12,y:y+.6,w:w-.3,h:h-.72,chartColors:[COBALT],lineSize:2,lineDataSymbol:"circle",lineDataSymbolSize:5,showLegend:false,showTitle:false,
            valAxisMinVal:tk[0],valAxisMaxVal:tk[tk.length-1],valAxisMajorUnit:tk.length>1?tk[1]-tk[0]:undefined,valAxisLabelFormatCode:"#,##0",
            valAxisLabelFontSize:9,catAxisLabelFontSize:9,valAxisLabelColor:MUTED,catAxisLabelColor:MUTED,valAxisLabelFontFace:SANS,catAxisLabelFontFace:SANS,
            valGridLine:{color:"E6E3DB",size:.5},catGridLine:{style:"none"},valAxisLineShow:false,catAxisLineColor:LINE});
        });
      },
      pubs:s=>{
        head(s,"Les publications","Le mois","en publications","");
        const cs=pubCounts(d), L=d.list, more=L.length>12, shown=more?L.slice(0,11):L;
        T(s,cs.flatMap(([v,w],i)=>[{text:String(v)+" ",options:{bold:true,fontSize:30,breakLine:false}},{text:w,options:{fontFace:SERIF,italic:true,fontSize:17,breakLine:i<cs.length-1}}]),{x:.6,y:2.2,w:3.6,h:4.4,valign:"middle",lineSpacingMultiple:1.05,paraSpaceAfter:8});
        if(!L.length)return;
        const cols=L.length>4?6:4, rows=Math.ceil(Math.min(12,L.length)/cols), g=.18, X0=4.6, AW=8.13, AH=4.5;
        const cw=Math.min((AW-(cols-1)*g)/cols,((AH-(rows-1)*g)/rows-.28)*.75), ch=cw/.75;
        shown.forEach((t,i)=>{const x=X0+(i%cols)*(cw+g), y=2.15+Math.floor(i/cols)*(ch+.28+g);
          img(s,"l"+t.id,x,y,cw,ch,t.subject);
          T(s,label(t.date).toUpperCase(),{x,y:y+ch+.05,w:cw,h:.2,fontSize:7.5,fontFace:MONO,color:MUTED});
        });
        if(more){const i=11, x=X0+(i%cols)*(cw+g), y=2.15+Math.floor(i/cols)*(ch+.28+g);
          s.addShape(p.ShapeType.rect,{x,y,w:cw,h:ch,fill:{color:BG},line:{color:"B9B6AE",dashType:"dash",width:.75}});
          T(s,"+"+(L.length-11),{x,y,w:cw,h:ch,fontSize:20,bold:true,align:"center",valign:"middle"});}
      },
      top:s=>{
        head(s,"À la une","Ce qui a","marché","");
        const c=d.top.length, g=.45, w=Math.min(3.25,(12.13-(c-1)*g)/c), x0=.6+(12.13-(c*w+(c-1)*g))/2;
        d.top.forEach((it,i)=>{const x=x0+i*(w+g), y=1.85;
          img(s,"t"+it.t.id,x,y,w,w,it.t.subject);
          s.addShape(p.ShapeType.roundRect,{x:x+.12,y:y+.12,w:.5,h:.26,rectRadius:.13,fill:{color:PAPER},line:{color:PAPER}});
          T(s,pad(i+1),{x:x+.12,y:y+.12,w:.5,h:.26,fontSize:9,fontFace:MONO,align:"center",valign:"middle"});
          T(s,it.t.subject,{x,y:y+w+.12,w,h:.34,fontSize:14,bold:true});
          T(s,(longLabel(it.t.date)+(FMT[formatOf(it.t)]?" · "+FMT[formatOf(it.t)]:"")).toUpperCase(),{x,y:y+w+.47,w,h:.22,fontSize:8,fontFace:MONO,color:MUTED});
          if(it.txt)T(s,it.txt,{x,y:y+w+.75,w,h:6.85-(y+w+.75),fontSize:13,fontFace:SERIF,italic:true});
        });
      },
      words:s=>{
        const [a,b]=WORDS_TITLE(d); head(s,"Et maintenant",a,b,"");
        const both=d.note&&d.next, w=both?(12.13-.3)/2:12.13, y=1.9, parts=[];
        if(d.note)parts.push(["Ce qu'on retient",d.note,BLUE]); if(d.next)parts.push(["Le mois prochain",d.next,PAPER]);
        // Hauteur des cartes : ajustée au texte le plus long (estimation), sans dépasser la page.
        const lines=txt=>{const fs=textSize(txt.length), cpl=Math.max(10,Math.floor((w-.6)*144/fs));return txt.split("\n").reduce((a,l)=>a+Math.max(1,Math.ceil(l.length/cpl)),0)*fs*1.38/72;};
        const h=Math.min(4.75,Math.max(1.7,.95+Math.max(...parts.map(q=>lines(q[1])))+.2));
        parts.forEach(([e,txt,fill],i)=>{const x=.6+i*(w+.3);
          card(s,x,y,w,h,fill); eye(s,e,x+.3,y+.28,w-.6,{fontSize:10});
          T(s,txt,{x:x+.3,y:y+.7,w:w-.6,h:h-.95,fontSize:textSize(txt.length),lineSpacingMultiple:1.15,fit:"shrink"});
        });
      }
    };
    plan.forEach((k,i)=>{
      const s=p.addSlide(); s.background={color:BG};
      build[k](s);
      if(i){T(s,(name+" · Bilan de "+mw).toUpperCase(),{x:.6,y:6.98,w:8,h:.25,fontSize:8.5,fontFace:MONO,color:MUTED});
        T(s,(AGENCY+" · "+(i+1)+"/"+n).toUpperCase(),{x:8.73,y:6.98,w:4,h:.25,fontSize:8.5,fontFace:MONO,color:MUTED,align:"right"});}
    });
    await p.writeFile({fileName:fileBase(d)+".pptx"});
    setStatus("Présentation téléchargée ✓ Elle s'ouvre dans PowerPoint et Keynote, et s'importe dans Google Slides ou Canva.");
  }catch(e){
    setStatus("La présentation n'a pas pu être créée. Réessaie dans un instant.",true);
  }finally{btn.disabled=false;btn.textContent=lab;}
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
// « folder » : une colonne Lien / Drive est reconnue pour ne pas être prise pour le titre, puis ignorée.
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
      const caption=map.caption!=null&&kind!=="story"?String(r[map.caption]??"").replace(/\r\n?/g,"\n").trim().slice(0,2200):"";
      impRows.push({date,subject,format:fm==="story"?null:fm,kind,dup,caption});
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
    h+=`<div class="tbl"><table class="data"><thead><tr><th>Date</th><th>Titre du post</th><th>Format</th><th>Légende</th><th>Client</th></tr></thead><tbody>${impRows.slice(0,300).map(r=>`<tr${r.dup?' class="dup"':""}><td>${esc(label(r.date))}</td><td>${esc(r.subject)}</td><td>${r.kind==="story"?"Story":esc(FMT[r.format]||"")}</td><td>${r.caption?"✓":""}</td><td>${r.kind==="client"?"oui":""}</td></tr>`).join("")}</tbody></table></div>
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
    const chunk=rows.slice(i,i+200).map(({date,subject,format,kind,caption})=>({date,subject,format,kind,caption}));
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
if(askedBilan!==null&&current==="stats"){
  if(askedBilan&&bilanMonths().includes(askedBilan))openBilan(askedBilan);
  else setStatus("Ce bilan n'est plus en ligne. Vos statistiques sont ci-dessous.",true);
}
})();
