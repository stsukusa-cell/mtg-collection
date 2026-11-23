// カード・セット情報の更新と価格履歴。holdings / purchases には一切書き込まない。
import * as db from './db.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export const sf=async u=>{await sleep(110);const r=await fetch(u,{headers:{Accept:'application/json'}});if(r.status===404)return null;if(!r.ok)throw new Error('Scryfall '+r.status);return r.json()};
const im=(c,k)=>c.image_uris?.[k]||c.card_faces?.[0]?.image_uris?.[k]||'';
const pf=c=>({setCode:c.set,setId:c.set_id,collectorNumber:c.collector_number,lang:c.lang,finishes:c.finishes,frameEffects:c.frame_effects||[],promoTypes:c.promo_types||[],borderColor:c.border_color,fullArt:c.full_art,artist:c.artist,rarity:c.rarity,releasedAt:c.released_at,imgSmall:im(c,'small'),imgNormal:im(c,'normal'),printedName:c.printed_name||null,tcgUri:c.purchase_uris?.tcgplayer||null});
export const cf=c=>{const f=c.card_faces?.[0]||{};return{nameEn:c.name,typeLine:c.type_line||f.type_line,manaCost:c.mana_cost||f.mana_cost,colors:c.colors||f.colors,power:c.power||f.power,toughness:c.toughness||f.toughness,oracleText:c.oracle_text||f.oracle_text}};
const nv=v=>typeof v==='string'?v.split('?')[0]:v??null;
const df=(a,b,ks)=>ks.filter(k=>JSON.stringify(nv(a[k]))!==JSON.stringify(nv(b[k])));
export async function check(say){const o={newSets:[],chSets:[],fillSets:[],chPr:[],chCards:[],names:[],err:[],lines:[]};
 say('セット一覧を取得中…');const sd=(await sf('https://api.scryfall.com/sets'))?.data||[],ls=new Map((await db.all('sets')).map(x=>[x.id,x]));
 for(const s of sd){const n={id:s.id,code:s.code,name:s.name,setType:s.set_type,releasedAt:s.released_at,block:s.block||null},l=ls.get(s.id);
  if(!l)o.newSets.push(n);else{const k=df(l,n,['code','name','setType']);if(k.length)o.chSets.push({n,k,old:l});else if(!l.releasedAt||l.block===undefined)o.fillSets.push(n)}}
 const prs=await db.all('printings'),cs=new Map((await db.all('cards')).map(x=>[x.id,x])),seen=new Set();let i=0;
 for(const p of prs){say(`印刷版を確認中 ${++i}/${prs.length}`);
  try{const c=await sf('https://api.scryfall.com/cards/'+p.id);if(!c){o.err.push(p.id+': Scryfallに存在しません');continue}
   const n=pf(c),k=df(p,n,Object.keys(n));if(k.length)o.chPr.push({p,n,k});
   if(!seen.has(p.cardId)){seen.add(p.cardId);const cn=cf(c),cc=cs.get(p.cardId),ck=cc?df(cc,cn,Object.keys(cn)):[];if(ck.length)o.chCards.push({c:cc,n:cn,k:ck})}}
  catch(e){o.err.push(p.id+': '+e.message)}}
 const need=[...cs.values()].filter(c=>!c.nameJa);
 for(let j=0;j<need.length;j+=10){const ch=need.slice(j,j+10);say(`日本語名を確認中 ${j}/${need.length}`);
  try{let u='https://api.scryfall.com/cards/search?unique=prints&q='+encodeURIComponent('('+ch.map(c=>'oracle_id:'+c.id).join(' or ')+') lang:ja');const got=new Map();
   while(u){const r=await sf(u);if(!r)break;for(const c of r.data)if(c.printed_name&&!got.has(c.oracle_id))got.set(c.oracle_id,c.printed_name);u=r.has_more?r.next_page:null}
   for(const c of ch)if(got.has(c.id))o.names.push({c,ja:got.get(c.id)})}catch(e){o.err.push('日本語名: '+e.message)}}
 const nm=id=>cs.get(id)?.nameEn||id;
 o.lines=[...o.newSets.slice(0,10).map(s=>`新規セット: ${s.name}（${s.code.toUpperCase()}）`),...o.chSets.slice(0,10).map(x=>`セット変更: ${x.old.name}（${x.k.join(', ')}）`),
  ...o.chPr.slice(0,15).map(x=>`印刷版: ${nm(x.p.cardId)} ${x.p.setCode.toUpperCase()} #${x.p.collectorNumber}（${x.k.join(', ')}）`),
  ...o.chCards.slice(0,10).map(x=>`カード情報: ${x.c.nameEn}（${x.k.join(', ')}）`),...o.names.slice(0,10).map(x=>`日本語名: ${x.c.nameEn} → ${x.ja}`)];
 return o}
export async function apply(o){
 for(const s of [...o.newSets,...o.chSets.map(x=>x.n),...o.fillSets])await db.put('sets',{...(await db.get('sets',s.id)),...s});
 for(const x of o.chPr)await db.put('printings',{...x.p,...x.n});
 for(const x of o.chCards)await db.put('cards',{...x.c,...x.n});
 for(const x of o.names)await db.put('cards',{...(await db.get('cards',x.c.id)),nameJa:x.ja});
 return db.put('updateLog',{at:new Date().toISOString(),newSets:o.newSets.length,chSets:o.chSets.length,chPr:o.chPr.length,chCards:o.chCards.length,names:o.names.length,errors:o.err.slice(0,20)})}
// ---- 価格履歴（取得できなかった価格は保存しない）
export const pkey=(h,src)=>(src==='hareruya'?[h.printingId,h.language,h.finish,h.condition]:src==='tcgplayer'?[h.printingId,h.finish,'tcg']:[h.printingId,h.finish]).join('|');
export const addPrice=(h,src,price,cur)=>db.put('priceHistory',{printingId:h.printingId,source:src,key:pkey(h,src),language:h.language,finish:h.finish,condition:src==='hareruya'?h.condition:null,price,currency:cur,at:new Date().toISOString()});
export async function sfPrice(h){const c=await sf('https://api.scryfall.com/cards/'+h.printingId);if(!c)throw new Error('Scryfallにこの印刷版が見つかりません。');
 const v=c.prices?.[{nonfoil:'usd',foil:'usd_foil',etched:'usd_etched'}[h.finish]];
 if(v==null)throw new Error('Scryfallにこの仕様のUSD価格がありません。価格は保存していません。');return addPrice(h,'scryfall',+v,'USD')}
// 指定した言語の同じ印刷版（セット・番号が同じ）をScryfallから取得する。見つからなければ別版に置き換えずエラーにする
export async function printingIn(c,lang){if(!lang||c.lang===lang)return c;
 const r=await sf(`https://api.scryfall.com/cards/${c.set}/${encodeURIComponent(c.collector_number)}/${lang}`);
 if(!r)throw new Error('この言語の印刷版が見つかりません（'+lang+'）。登録しません。');return r}
// Scryfall参考価格(USD)を一括取得。24時間以内に取得済みのものはスキップ。取得できなかった価格は保存しない
export async function bulkSfPrices(items,say,cancel){const PH=await db.all('priceHistory'),seen=new Set(),todo=[],r={ok:0,skip:0,none:0,err:0,total:0,errors:[]};
 for(const h of items){const k=pkey(h,'scryfall');if(!seen.has(k)){seen.add(k);todo.push({h,k})}}
 r.total=todo.length;let i=0;
 for(const{h,k}of todo){if(cancel&&cancel())break;say(`Scryfall価格を取得中… ${++i}/${todo.length}`);
  const last=PH.filter(x=>x.key===k).sort((a,b)=>a.at.localeCompare(b.at)).at(-1);
  if(last&&Date.now()-new Date(last.at)<20*36e5){r.skip++;continue}
  try{await sfPrice(h);r.ok++}catch(e){if(/USD価格がありません/.test(e.message))r.none++;else{r.err++;r.errors.push(e.message)}}}
 return r}
// 為替レート（USD→円）。実効レート = 設定レート × (1 + 手数料%)。手数料の初期値は0.38%
export async function fxEff(){const s=await db.get('settings','fx');if(!s?.rate)return null;const fee=s.fee??0.38;return{rate:s.rate,fee,eff:s.rate*(1+fee/100)}}
// ---- 外部サイトへのリンク
// Wisdom Guild（WHISPER Card Database）：カード名のページ
export const wisdomUrl=c=>'https://whisper.wisdom-guild.net/card/'+encodeURIComponent((c?.nameEn||'').split(' // ')[0]).replace(/%20/g,'+')+'/';
// 晴れる屋の商品検索。mode: 'ver'=名前＋セット指定(cardset)＋Foil/通常の指定, 'num'=さらに(コレクター番号)を加える, 'name'=名前のみ
// セットの絞り込みは、晴れる屋の内部ID(cardset)で行う。IDは公開されていないため、確認できたものを初期値にし、残りは利用者が登録する
const HRSEED={war:208,jmp:238,dkm:43,c21:262,dmc:304,fin:392};
export async function hrMap(){return{...HRSEED,...((await db.get('settings','hrsets'))?.map||{})}}
export async function hrSave(code,id){const s=await db.get('settings','hrsets'),map={...(s?.map||{})};if(id)map[String(code).toLowerCase()]=+id;else delete map[String(code).toLowerCase()];await db.put('settings',{...(s||{}),id:'hrsets',map})}
export const parseHrId=t=>{const m=String(t).match(/cardset(?:%5B\d*%5D|\[\d*\])?=(\d+)/i)||String(t).trim().match(/^(\d+)$/);return m?+m[1]:null};
export function hareruyaUrl(c,p,x,mode='ver',map={}){
 const name=(x?.language==='ja'?(c?.nameJa||p?.printedName):null)||c?.nameEn||'',cn=p?.collectorNumber||'',code=(p?.setCode||'').toLowerCase(),id=map[code],parts=[name];
 // 「ザ・リスト」(PLST)など、商品名にセット略号が使われない版は、商品名の「(V14-3)」形式の番号で探す
 const listLike=code==='plst'||/^[A-Za-z0-9]+-\d+$/.test(cn);
 if((mode==='num'||(mode==='ver'&&!id&&listLike))&&cn)parts.push('('+(/^\d+$/.test(cn)?cn.padStart(3,'0'):cn)+')');
 let u='https://www.hareruyamtg.com/ja/products/search?product='+encodeURIComponent(parts.join(' '));
 if(mode!=='name'){if(id)u+='&cardset='+id;if(x&&x.finish)u+='&foilFlg%5B0%5D='+(x.finish==='nonfoil'?0:1)}
 return u}
