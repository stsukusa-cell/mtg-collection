import * as db from './db.js';
const ST=['cards','printings','sets','holdings','purchases','receipts','locations','changeLog','priceHistory','updateLog','sales','decks','deckEntries','wishlist'];
const te=new TextEncoder(),td=new TextDecoder();
const T=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t.push(c>>>0)}return t})();
const crc=u=>{let c=-1;for(const b of u)c=T[(c^b)&255]^(c>>>8);return(~c)>>>0};
const sha=async u=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',u))].map(b=>b.toString(16).padStart(2,'0')).join('');
// 無圧縮ZIP（標準ツールでも開ける）
function zip(files){const parts=[],cd=[];let off=0;
 for(const[n,d]of files){const nb=te.encode(n),c=crc(d),l=new DataView(new ArrayBuffer(30)),h=new DataView(new ArrayBuffer(46));
  l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint32(14,c,true);l.setUint32(18,d.length,true);l.setUint32(22,d.length,true);l.setUint16(26,nb.length,true);
  h.setUint32(0,0x02014b50,true);h.setUint16(4,20,true);h.setUint16(6,20,true);h.setUint16(8,0x800,true);h.setUint32(16,c,true);h.setUint32(20,d.length,true);h.setUint32(24,d.length,true);h.setUint16(28,nb.length,true);h.setUint32(42,off,true);
  parts.push(l,nb,d);cd.push(h,nb);off+=30+nb.length+d.length}
 const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);
 e.setUint32(12,cd.reduce((a,x)=>a+x.byteLength,0),true);e.setUint32(16,off,true);return new Blob([...parts,...cd,e],{type:'application/zip'})}
async function unzip(file){const buf=await file.arrayBuffer(),v=new DataView(buf),u=new Uint8Array(buf);
 let e=buf.byteLength-22;while(e>=0&&v.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw new Error('バックアップファイルの形式が正しくありません。');
 const n=v.getUint16(e+10,true),out=new Map();let p=v.getUint32(e+16,true);
 for(let i=0;i<n;i++){const cs=v.getUint32(p+20,true),nl=v.getUint16(p+28,true),xl=v.getUint16(p+30,true),cl=v.getUint16(p+32,true),lo=v.getUint32(p+42,true);
  if(v.getUint16(p+10,true)!==0)throw new Error('非対応のZIP形式です。このアプリで作ったバックアップを選んでください。');
  const s=lo+30+v.getUint16(lo+26,true)+v.getUint16(lo+28,true);out.set(td.decode(u.subarray(p+46,p+46+nl)),u.slice(s,s+cs));p+=46+nl+xl+cl}return out}
async function build(){const files=[],counts={};
 for(const s of ST){const rows=await db.allRaw(s);counts[s]=rows.length;
  files.push(['data/'+s+'.json',te.encode(JSON.stringify(rows.map(({blob,...x})=>x)))]);
  if(s==='receipts')for(const r of rows)if(r.blob)files.push(['receipts/'+r.id+'.pdf',new Uint8Array(await r.blob.arrayBuffer())])}
 const hashes={};for(const[n,d]of files)hashes[n]=await sha(d);
 const man={app:'mtg-collection',format:1,createdAt:new Date().toISOString(),deviceId:db.deviceId(),counts,hashes};
 return{blob:zip([['manifest.json',te.encode(JSON.stringify(man,null,1))],...files]),man}}
// 読み込み＋整合性検査（SHA-256）
export async function read(file){const z=await unzip(file),mj=z.get('manifest.json');
 if(!mj)throw new Error('manifest.json がありません。バックアップファイルではない可能性があります。');
 const man=JSON.parse(td.decode(mj));if(man.app!=='mtg-collection')throw new Error('このアプリのバックアップではありません。');
 const bad=[];for(const[n,h]of Object.entries(man.hashes)){const d=z.get(n);if(!d||await sha(d)!==h)bad.push(n)}
 if(bad.length)throw new Error('バックアップが破損しています（'+bad.slice(0,3).join(', ')+(bad.length>3?' ほか':'')+'）。復元は実行しません。');
 const data={},pdfs=new Map();for(const s of ST){const f=z.get('data/'+s+'.json');data[s]=f?JSON.parse(td.decode(f)):[]}
 for(const r of data.receipts)if(z.has('receipts/'+r.id+'.pdf'))pdfs.set(r.id,z.get('receipts/'+r.id+'.pdf'));return{man,data,pdfs}}
const attach=(x,p)=>{if(x.id&&p.pdfs.has(x.id)&&!x.deletedAt)x.blob=new Blob([p.pdfs.get(x.id)],{type:'application/pdf'});return x};
export async function restore(p){for(const s of ST)await db.clear(s);for(const s of ST)for(const x of p.data[s])await db.putRaw(s,s==='receipts'?attach(x,p):x)}
// 手動同期：同じIDは更新日時が新しい方を採用。削除印も取り込む
export async function merge(p){const r={add:0,upd:0,keep:0};
 for(const s of ST)for(const x of p.data[s]){const l=await db.get(s,x.id);if(s==='receipts')attach(x,p);
  if(!l){await db.putRaw(s,x);r.add++}else if(x.updatedAt>l.updatedAt){if(s==='receipts'&&!x.deletedAt&&!x.blob&&l.blob)x.blob=l.blob;await db.putRaw(s,x);r.upd++}else r.keep++}return r}
const dl=(blob,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)};
async function toFolder(blob,name){let h=(await db.get('settings','dir'))?.handle;
 if(!h){h=await showDirectoryPicker({mode:'readwrite',id:'mtg-backup'});await db.put('settings',{id:'dir',handle:h})}
 else if(await h.requestPermission({mode:'readwrite'})!=='granted')throw new Error('フォルダへの書き込みが許可されませんでした。');
 const w=await(await h.getFileHandle(name,{create:true})).createWritable();await w.write(blob);await w.close();
 const ns=[];for await(const[n]of h.entries())if(/^mtg-backup-\d{8}-\d{6}\.zip$/.test(n))ns.push(n);ns.sort();for(const n of ns.slice(0,-5))await h.removeEntry(n)}
export async function backup(mode){const{blob,man}=await build(),d=new Date(),z=n=>String(n).padStart(2,'0'),
 name=`mtg-backup-${d.getFullYear()}${z(d.getMonth()+1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.zip`;
 if(mode==='folder')await toFolder(blob,name);else dl(blob,name);
 await db.put('settings',{id:'lastBackup',at:man.createdAt,mode});return name}
const q=v=>{v=String(v??'');return/[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
export async function exportCsv(kind){const[h,pr,c,s,pu,l]=await Promise.all(['holdings','printings','cards','sets','purchases','locations'].map(x=>db.all(x)));
 const P=new Map(pr.map(x=>[x.id,x])),C=new Map(c.map(x=>[x.id,x])),S=new Map(s.map(x=>[x.id,x])),L=new Map(l.map(x=>[x.id,x])),H=new Map(h.map(x=>[x.id,x]));
 const base=x=>{const p=P.get(x.printingId),k=C.get(p?.cardId);return[k?.nameJa||p?.printedName,k?.nameEn,p?.setCode,S.get(p?.setId)?.name,p?.collectorNumber,x.language,x.finish,x.condition]};
 const head=['カード名(日本語)','カード名(英語)','セット略号','セット名','コレクター番号','言語','仕様','状態'];
 const rows=kind==='holdings'?[[...head,'枚数','保管場所','備考'],...h.map(x=>[...base(x),x.quantity,L.get(x.locationId)?.name,x.note])]
  :[['購入日',...head,'枚数','単価','合計','店舗'],...pu.filter(x=>H.has(x.holdingId)).map(x=>[x.date,...base(H.get(x.holdingId)),x.qty,x.unitPrice,x.totalAmount,x.store])];
 dl(new Blob(['\ufeff'+rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv'}),(kind==='holdings'?'owned-cards':'purchases')+'.csv')}
