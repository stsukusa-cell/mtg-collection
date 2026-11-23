// データアクセス層（画面から分離）。全レコードに同期用の共通項目を付与する。
const STORES={cards:[],printings:['cardId'],sets:['code'],holdings:['printingId'],purchases:['holdingId'],receipts:[],locations:[],changeLog:[],settings:[],priceHistory:['printingId'],updateLog:[],sales:['holdingId'],decks:[],deckEntries:['deckId'],wishlist:[]};
let _db;
export const uuid=()=>crypto.randomUUID();
export function deviceId(){let d=localStorage.getItem('deviceId');if(!d){d=uuid();localStorage.setItem('deviceId',d)}return d}
export function open(){if(_db)return Promise.resolve(_db);
 return new Promise((res,rej)=>{const r=indexedDB.open('mtg-collection',3);
  r.onupgradeneeded=()=>{for(const[s,ix]of Object.entries(STORES)){if(r.result.objectStoreNames.contains(s))continue;const st=r.result.createObjectStore(s,{keyPath:'id'});ix.forEach(i=>st.createIndex(i,i))}};
  r.onsuccess=()=>{_db=r.result;res(_db)};r.onerror=()=>rej(r.error)})}
const rq=r=>new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
export async function get(s,id){const d=await open();return rq(d.transaction(s).objectStore(s).get(id))}
export async function all(s){const d=await open();return(await rq(d.transaction(s).objectStore(s).getAll())).filter(x=>!x.deletedAt)}
export async function where(s,ix,v){const d=await open();return(await rq(d.transaction(s).objectStore(s).index(ix).getAll(v))).filter(x=>!x.deletedAt)}
export async function put(s,rec){const d=await open(),now=new Date().toISOString();
 const old=rec.id?await get(s,rec.id):null,r={...rec};
 r.id=r.id||uuid();r.createdAt=old?.createdAt||now;r.updatedAt=now;r.deviceId=deviceId();r.rev=(old?.rev||0)+1;
 const log={id:uuid(),store:s,recordId:r.id,op:!old?'create':r.deletedAt?'delete':'update',rev:r.rev,at:now,deviceId:r.deviceId,syncState:'pending',opId:cur.id,label:cur.label,before:old||null};
 const tx=d.transaction([s,'changeLog'],'readwrite');tx.objectStore(s).put(r);tx.objectStore('changeLog').put(log);
 await new Promise((a,b)=>{tx.oncomplete=a;tx.onerror=()=>b(tx.error)});if(s==='holdings')await syncDeck(r);return r}
export async function remove(s,id){const r=await get(s,id);return put(s,{...r,deletedAt:new Date().toISOString()})}
// ---- バックアップ・復元用（改訂番号を変えずに読み書きする）
export async function allRaw(s){const d=await open();return rq(d.transaction(s).objectStore(s).getAll())}
export async function putRaw(s,r){const d=await open(),tx=d.transaction(s,'readwrite');tx.objectStore(s).put(r);await new Promise((a,b)=>{tx.oncomplete=a;tx.onerror=()=>b(tx.error)})}
export async function clear(s){const d=await open(),tx=d.transaction(s,'readwrite');tx.objectStore(s).clear();await new Promise((a,b)=>{tx.oncomplete=a;tx.onerror=()=>b(tx.error)})}

// ---- 操作単位の取り消し・初期化
let cur={id:'init',label:''};
export const newOp=label=>{cur={id:uuid(),label:label||'操作'}};
const USER=['holdings','purchases','receipts','locations','priceHistory','sales','decks','deckEntries','wishlist'];
export async function undoPlan(){const L=(await allRaw('changeLog')).filter(x=>x.opId&&x.before!==undefined&&USER.includes(x.store)&&!x.undone);if(!L.length)return null;
 const last=L.reduce((a,b)=>a.at>b.at?a:b),rows=L.filter(x=>x.opId===last.opId).sort((a,b)=>b.at.localeCompare(a.at));return{label:last.label,at:last.at,rows}}
export async function undoApply(plan){const now=new Date().toISOString();
 for(const x of plan.rows){const c=await get(x.store,x.recordId);
  if(x.before)await putRaw(x.store,{...x.before,updatedAt:now,rev:(c?.rev||x.before.rev||0)+1,deviceId:deviceId()});
  else if(c)await putRaw(x.store,{...c,deletedAt:now,updatedAt:now,rev:(c.rev||0)+1,deviceId:deviceId(),...(x.store==='receipts'?{blob:null}:{})});
  await putRaw('changeLog',{...x,undone:true})}}
export async function delRaw(s,id){const d=await open(),tx=d.transaction(s,'readwrite');tx.objectStore(s).delete(id);await new Promise((a,b)=>{tx.oncomplete=a;tx.onerror=()=>b(tx.error)})}
export async function resetAll(withRef){for(const s of [...USER,'updateLog','changeLog',...(withRef?['cards','printings','sets']:[])])await clear(s);
 for(const k of['syncBase','syncLast'])await delRaw('settings',k)}

// 保管場所が「デッキ」の所有カードは、デッキリストの行（holdingIdで紐付け）を所有枚数に合わせて自動で作成・更新・削除する
async function syncDeck(h){const es=(await all('deckEntries')).filter(e=>e.holdingId===h.id),now=new Date().toISOString();
 if(!(h.deckId&&!h.deletedAt&&h.quantity>0)){for(const e of es)await put('deckEntries',{...e,deletedAt:now});return}
 const p=await get('printings',h.printingId);if(!p)return;const e=es[0],board=h.deckBoard||'main';
 if(!e||e.deckId!==h.deckId||e.board!==board||e.qty!==h.quantity||e.cardId!==p.cardId)await put('deckEntries',{...(e||{}),deckId:h.deckId,cardId:p.cardId,board,qty:h.quantity,holdingId:h.id});
 for(const x of es.slice(1))await put('deckEntries',{...x,deletedAt:now})}
