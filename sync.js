// Googleドライブ同期（drive.file権限：このアプリが作ったファイルだけにアクセス）
import * as db from './db.js';
import * as bk from './backup.js';
const ST=['cards','printings','sets','holdings','purchases','receipts','locations','priceHistory','updateLog','sales','decks','deckEntries','wishlist'];
const REF=['cards','printings','sets'],APP=['priceHistory','updateLog'],META=['createdAt','updatedAt','deviceId','rev'];
const CID='369198679168-rguudq4a3necau1b99neve2s98em5d93.apps.googleusercontent.com',FOLDER='MTG所有カード帳';
const D='https://www.googleapis.com/drive/v3/files',U='https://www.googleapis.com/upload/drive/v3/files';
let tok=null,exp=0;
const gis=()=>new Promise((res,rej)=>{if(window.google?.accounts?.oauth2)return res();const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.onload=res;s.onerror=()=>rej(new Error('Google認証を読み込めません。通信状態を確認してください。'));document.head.append(s)});
async function token(cid){if(tok&&Date.now()<exp)return tok;await gis();
 return new Promise((res,rej)=>google.accounts.oauth2.initTokenClient({client_id:cid,scope:'https://www.googleapis.com/auth/drive.file',
  callback:r=>{if(r.error)return rej(new Error('Google認証に失敗しました: '+r.error));tok=r.access_token;exp=Date.now()+(r.expires_in-60)*1000;res(tok)},
  error_callback:e=>rej(new Error('Google認証が完了しませんでした（'+(e.type||'不明')+'）'))}).requestAccessToken({}))}
const api=async(t,u,o={})=>{const r=await fetch(u,{...o,headers:{Authorization:'Bearer '+t,...o.headers}});if(!r.ok)throw new Error('Googleドライブのエラー '+r.status+(r.status===401?'（再認証してください）':''));return r};
async function folder(t){const q=encodeURIComponent(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`),j=await(await api(t,`${D}?q=${q}&orderBy=createdTime&fields=files(id)`)).json();
 if(j.files[0])return j.files[0].id;return(await(await api(t,D,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:FOLDER,mimeType:'application/vnd.google-apps.folder'})})).json()).id}
async function list(t,f){const out=[];let pg='';do{const q=encodeURIComponent(`'${f}' in parents and trashed=false`),j=await(await api(t,`${D}?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name)${pg?'&pageToken='+pg:''}`)).json();out.push(...j.files);pg=j.nextPageToken}while(pg);return out}
async function up(t,f,name,blob,mime,id){const b='b'+crypto.randomUUID(),meta=id?{name}:{name,parents:[f]};
 return api(t,`${U}${id?'/'+id:''}?uploadType=multipart`,{method:id?'PATCH':'POST',headers:{'Content-Type':'multipart/related; boundary='+b},body:new Blob([`--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`,blob,`\r\n--${b}--`])})}
const norm=o=>JSON.stringify(Object.keys(o).filter(k=>!META.includes(k)&&k!=='blob').sort().map(k=>[k,o[k]])),same=(a,b)=>norm(a)===norm(b);
async function snapshot(){const data={};for(const s of ST)data[s]=(await db.allRaw(s)).map(({blob,...x})=>x);return{app:'mtg-collection',deviceId:db.deviceId(),at:new Date().toISOString(),data}}
// 1) 他端末の変更を読み、取り込み予定と競合を作る（この時点では何も書き換えない）
async function pull(cid,say){const t=await token(cid);say('Googleドライブを確認中…');const f=await folder(t),files=await list(t,f),base=(await db.get('settings','syncBase'))?.map||{};
 const plan={t,f,files,w:new Map(),conf:[],add:0,take:0},me='data-'+db.deviceId()+'.json';
 for(const fl of files.filter(x=>/^data-.+\.json$/.test(x.name)&&x.name!==me)){say('他の端末のデータを読み込み中…');const snap=await(await api(t,`${D}/${fl.id}?alt=media`)).json();
  for(const s of ST)for(const r of snap.data[s]||[]){const l=await db.get(s,r.id),k=s+':'+r.id,mark=kind=>{const o=plan.w.get(k);if(!o||o.r.updatedAt<r.updatedAt){if(!o)plan[kind]++;plan.w.set(k,{s,r})}};
   if(!l){mark('add');continue}
   if(APP.includes(s)){if(r.deletedAt&&!l.deletedAt)mark('take');continue}
   if(r.updatedAt===l.updatedAt||same(l,r))continue;
   if(REF.includes(s)){if(r.updatedAt>l.updatedAt)mark('take');continue}
   const b=base[k]||'',lc=l.updatedAt>b,rc=r.updatedAt>b;
   if(rc&&!lc)mark('take');else if(rc&&lc&&!plan.conf.some(c=>c.s===s&&c.l.id===l.id))plan.conf.push({s,l,r})}}
 for(const c of plan.conf)plan.w.delete(c.s+':'+c.l.id);return plan}
// 2) 反映（競合は選択結果に従う）→ PDF同期 → 自分の変更を書き出し
async function finish(plan,ch,say){const{t,f}=plan;if(plan.w.size+plan.conf.length){say('取り込み前のバックアップを保存中…');await bk.backup('download')}
 say('取り込み中…');const keep=(s,x,l)=>db.putRaw(s,s==='receipts'&&!x.deletedAt&&l?.blob?{...x,blob:l.blob}:x);
 for(const{s,r}of plan.w.values())await keep(s,r,await db.get(s,r.id));
 for(let i=0;i<plan.conf.length;i++){const{s,l,r}=plan.conf[i];if(ch[i]==='remote')await keep(s,r,l);else await db.putRaw(s,{...l,updatedAt:new Date().toISOString(),rev:Math.max(l.rev||0,r.rev||0)+1,deviceId:db.deviceId()})}
 say('レシートPDFを同期中…');const names=new Set(plan.files.map(x=>x.name));
 for(const r of await db.allRaw('receipts')){if(r.deletedAt)continue;const n='receipt-'+r.id+'.pdf';
  if(!r.blob){const fl=plan.files.find(x=>x.name===n);if(fl){const b=await(await api(t,`${D}/${fl.id}?alt=media`)).blob();await db.putRaw('receipts',{...r,blob:new Blob([b],{type:'application/pdf'})})}}
  else if(!names.has(n))await up(t,f,n,r.blob,'application/pdf')}
 say('変更を書き出し中…');const mine='data-'+db.deviceId()+'.json';
 await up(t,f,mine,new Blob([JSON.stringify(await snapshot())],{type:'application/json'}),'application/json',plan.files.find(x=>x.name===mine)?.id);
 const map={};for(const s of ST)for(const x of await db.allRaw(s))map[s+':'+x.id]=x.updatedAt;
 await db.putRaw('settings',{id:'syncBase',map});await db.putRaw('settings',{id:'syncLast',at:new Date().toISOString()})}
const sh=v=>String(JSON.stringify(v)??'なし').slice(0,40);
async function lab(s,x){if(s==='holdings'){const p=await db.get('printings',x.printingId),c=p&&await db.get('cards',p.cardId);return'所有カード: '+(c?.nameJa||c?.nameEn||x.id)+' '+(p?.setCode||'').toUpperCase()}
 return s==='purchases'?`購入履歴: ${x.date||'日付なし'} ×${x.qty}`:s+': '+x.id.slice(0,8)}
export async function mount(X,box){gis().catch(()=>{});const cfg=(await db.get('settings','syncCfg'))?.cid||CID,last=await db.get('settings','syncLast');
 box.innerHTML=`<p class=muted>最終同期: ${last?new Date(last.at).toLocaleString('ja-JP'):'未実施'}。自分のGoogleドライブの「${FOLDER}」フォルダに保存します（このアプリが作ったファイルだけを扱います）。競合した変更は、確認してから反映します。</p>
 <form class=row id=cf><input name=c value="${X.esc(cfg)}" style="flex:1 1 320px" aria-label="クライアントID"><button class=sub>クライアントIDを保存</button></form><div class=row><button id=sb2>今すぐ同期</button></div><p id=ss class=muted></p><div id=sc></div>`;
 const say=t=>X.$('#ss').textContent=t,cid=()=>X.$('#cf').c.value.trim();
 X.$('#cf').onsubmit=async e=>{e.preventDefault();await db.putRaw('settings',{id:'syncCfg',cid:cid()});say('保存しました。')};
 X.$('#sb2').onclick=async()=>{const b=X.$('#sb2');b.disabled=true;X.$('#sc').innerHTML='';
  try{const plan=await pull(cid(),say),res=()=>say(`同期しました（他端末から追加 ${plan.add}件・更新 ${plan.take}件）。`);
   if(!plan.conf.length){await finish(plan,[],say);res();b.disabled=false;return}
   const rows=[];for(const[i,c]of plan.conf.entries()){const ks=Object.keys({...c.l,...c.r}).filter(k=>!META.includes(k)&&k!=='blob'&&JSON.stringify(c.l[k])!==JSON.stringify(c.r[k]));
    rows.push(`<div class=item style="grid-template-columns:1fr"><div><b>${X.esc(await lab(c.s,c.l))}</b><br><span class=muted>${ks.map(k=>X.esc(`${k}：この端末 ${sh(c.l[k])} ／ 他の端末 ${sh(c.r[k])}`)).join('<br>')}</span><br><select data-c=${i}><option value="">選択してください</option><option value=local>この端末の内容を採用</option><option value=remote>他の端末の内容を採用</option></select></div></div>`)}
   say(`競合が${plan.conf.length}件あります。どちらを採用するか選んでください（選ぶまで何も反映しません）。`);
   X.$('#sc').innerHTML=rows.join('')+'<button id=ap2>選択した内容で同期する</button>';
   X.$('#ap2').onclick=async()=>{const ch=[...X.$('#sc').querySelectorAll('select')].map(s=>s.value);if(ch.some(v=>!v))return alert('すべての競合で、採用する内容を選んでください。');
    X.$('#ap2').disabled=true;try{await finish(plan,ch,say);X.$('#sc').innerHTML='';res()}catch(e){say(e.message)}}}
  catch(e){say(e.message)}b.disabled=false}}
