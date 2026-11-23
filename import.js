// CSV一括登録（所有カード）とデッキリスト取り込み。印刷版はScryfallで特定し、似た別版への置き換えはしない。
import * as db from './db.js';
import {cf} from './update.js';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const sf=async p=>{await sleep(110);const r=await fetch('https://api.scryfall.com'+p,{headers:{Accept:'application/json'}});if(r.status===404)return null;if(!r.ok)throw new Error('Scryfall '+r.status);return r.json()};
const LJ={日本語:'ja',英語:'en',簡体字中国語:'zhs',繁体字中国語:'zht',韓国語:'ko',ドイツ語:'de',フランス語:'fr',イタリア語:'it',スペイン語:'es',ポルトガル語:'pt',ロシア語:'ru'};
const FJ={通常:'nonfoil',nonfoil:'nonfoil',foil:'foil',エッチングfoil:'etched',エッチング:'etched',etched:'etched'};
const HD={'セット略号':'set','コレクター番号':'num','カード名(英語)':'name','言語':'lang','仕様':'fin','状態':'cond','枚数':'qty','購入日':'date','購入単価':'unit','購入店舗':'store','保管場所':'loc','備考':'note','カード名(日本語)':'jname','カード名':'jname'};
const JA=/[^\x00-\x7F]/;
const nrm=s=>String(s||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
// 日本語のカード名から、その名前の日本語版の印刷版を探す（完全一致のみ。見つからなければnull）
async function findByJa(name,set){const q0=(set?`set:${set.toLowerCase()} `:'')+'lang:ja ';
 for(const q of [q0+'!"'+name+'"',q0+'"'+name+'"']){const r=await sf('/cards/search?unique=prints&order=released&q='+encodeURIComponent(q)),ex=(r?.data||[]).filter(c=>nrm(c.printed_name)===nrm(name));if(ex.length)return ex[0]}
 return null}
function parse(t){t=t.replace(/^\ufeff/,'');const rows=[];let r=[],c='',q=false;
 for(let i=0;i<t.length;i++){const ch=t[i];if(q){if(ch==='"'){if(t[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}
  else if(ch==='"')q=true;else if(ch===','){r.push(c);c=''}
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;r.push(c);c='';if(r.some(x=>x!==''))rows.push(r);r=[]}else c+=ch}
 r.push(c);if(r.some(x=>x!==''))rows.push(r);return rows}
async function resolveRow(o){const set=o.set.toLowerCase(),e=encodeURIComponent;let c;
 if(set&&o.num)c=await sf(`/cards/${set}/${e(o.num)}${o.lang?'/'+o.lang:''}`);
 else if(set&&o.name){if(JA.test(o.name)){if(o.lang&&o.lang!=='ja')throw new Error('日本語のカード名の行は、言語を日本語にしてください');c=await findByJa(o.name,set)}else{if(o.lang&&o.lang!=='en')throw new Error('言語版を特定するにはコレクター番号が必要です');c=await sf(`/cards/named?exact=${e(o.name)}&set=${set}`)}}
 else throw new Error('セット略号とコレクター番号（またはカード名）が必要です');
 if(!c)throw new Error('該当する印刷版が見つかりません'+(o.lang?'（言語: '+o.lang+'）':''));return c}
function parseDeck(t){const out=[],ex=/^(sideboard|サイドボード|deck)\s*$/im.test(t);let side=false,seen=false;
 for(const raw of t.split(/\r?\n/)){const l=raw.trim().normalize('NFKC');if(!l){if(!ex&&seen)side=true;continue}if(/^(\/\/|#)/.test(l))continue;
  if(/^(sideboard|サイドボード):?$/i.test(l)){side=true;continue}if(/^(deck|main|メイン|commander|companion):?$/i.test(l)){side=false;continue}
  let sb=side,s=l;if(/^SB:\s*/i.test(s)){sb=true;s=s.replace(/^SB:\s*/i,'')}
  const m=s.match(/^(\d+)\s*x?\s+(.+?)(?:\s+\(([A-Za-z0-9]+)\)(?:\s+(\S+))?)?$/);if(!m){out.push({line:l,err:'形式を解釈できません'});continue}
  seen=true;out.push({line:l,qty:+m[1],name:m[2].replace(/[《》「」『』]/g,'').trim(),set:m[3],num:m[4],side:sb})}return out}
export async function view(X){const{$,app,esc,COND}=X;
 app.innerHTML=`<h2>取り込み</h2><p class=muted>取り込み前に、設定画面でバックアップを取っておくことをおすすめします。同じCSVを2回登録すると、枚数が2回加算されます。</p>
 <h3>所有カードのCSV一括登録</h3><p class=muted>必須: セット略号＋コレクター番号（またはカード名［英語・日本語］＋セット略号）、状態（${COND.join('/')}）、枚数。言語・仕様・購入日・購入単価・購入店舗・保管場所・備考は任意です。所有カード一覧のCSV出力もそのまま取り込めます。</p>
 <div class=row><button class=sub id=tp>テンプレートをダウンロード</button><input type=file id=cv accept=".csv"></div><div id=cp></div>
 <h3>デッキリストの取り込み</h3><p class=muted>「4 Lightning Bolt」形式（Arena/MTGO）に対応します。カード名は、英語・日本語のどちらの正式名称でも取り込めます（日本語は完全一致）。所有していないカードも登録でき、所有枚数との照合で不足が表示されます。デッキ画面の「不足分をまとめて所有登録」から、所有カードに登録できます。</p>
 <form class=f id=dl><label>デッキ名<input name=n required value="取り込みデッキ"></label><label class=wide>デッキリスト<textarea name=t rows=8 required></textarea></label><button class=wide>内容を確認</button></form><div id=dp></div>`;
 $('#tp').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeffセット略号,コレクター番号,カード名(英語),カード名(日本語),言語,仕様,状態,枚数,購入日,購入単価,購入店舗,保管場所,備考\r\nneo,1,,,ja,nonfoil,NM,1,2024-01-01,100,店舗名,ストレージA,サンプル行\r\n'],{type:'text/csv'}));a.download='import-template.csv';a.click()};
 $('#cv').onchange=async e=>{const f=e.target.files[0];if(!f)return;const box=$('#cp'),rs=parse(await f.text());
  const idx={};(rs[0]||[]).forEach((h,i)=>{const k=HD[h.trim()];if(k)idx[k]=i});
  if(idx.cond==null||idx.qty==null){box.innerHTML='<p class=err>「状態」「枚数」の列が見つかりません。テンプレートの見出しを使ってください。</p>';return}
  const g=(r,k)=>(idx[k]==null?'':(r[idx[k]]||'')).trim(),items=[];
  for(let i=1;i<rs.length;i++){const r=rs[i],o={n:i+1,set:g(r,'set'),num:g(r,'num'),name:g(r,'name')||g(r,'jname'),lang:g(r,'lang'),fin:g(r,'fin'),cond:g(r,'cond'),qty:g(r,'qty'),date:g(r,'date'),unit:g(r,'unit'),store:g(r,'store'),loc:g(r,'loc'),note:g(r,'note')};
   box.textContent=`カードを特定中… ${i}/${rs.length-1}`;
   try{o.lang=LJ[o.lang]||o.lang.toLowerCase();o.fk=o.fin?FJ[o.fin.toLowerCase()]:null;const q=+o.qty;
    if(!COND.includes(o.cond))throw new Error('状態は '+COND.join('/')+' のいずれかにしてください');
    if(!(q>0&&Number.isInteger(q)))throw new Error('枚数が正しくありません');if(o.unit!==''&&!(+o.unit>=0))throw new Error('購入単価が正しくありません');
    if(o.fin&&!o.fk)throw new Error('仕様が正しくありません');
    o.c=await resolveRow(o);o.fk=o.fk||o.c.finishes[0];if(!o.c.finishes.includes(o.fk))throw new Error('この印刷版にはその仕様がありません（'+o.c.finishes.join('/')+'）');o.q=q}
   catch(er){o.err=er.message}items.push(o)}
  const ok=items.filter(o=>!o.err),ng=items.filter(o=>o.err);
  box.innerHTML=`<p>登録できる行 <b>${ok.length}</b>件 / エラー <b class=err>${ng.length}</b>件（エラー行は登録されません）</p><table><tr><th>行<th>カード<th>言語<th>仕様<th>状態<th>枚数<th>結果</tr>${items.map(o=>`<tr><td>${o.n}<td>${esc(o.c?(o.c.printed_name||o.c.name)+' '+o.c.set.toUpperCase()+' #'+o.c.collector_number:o.set+' '+o.num+' '+o.name)}<td>${esc(o.lang)}<td>${esc(o.fk||o.fin)}<td>${esc(o.cond)}<td>${esc(o.qty)}<td>${o.err?'<span class=err>'+esc(o.err)+'</span>':'OK'}</tr>`).join('')}</table>${ok.length?'<button id=go>OKの行を登録する</button>':''}`;
  if(ok.length)$('#go').onclick=async()=>{$('#go').disabled=true;const locs=new Map((await db.all('locations')).map(l=>[l.name,l.id]));
   try{for(const o of ok){const pid=await X.savePrinting(o.c);let lid=null;if(o.loc){lid=locs.get(o.loc);if(!lid){lid=(await db.put('locations',{name:o.loc})).id;locs.set(o.loc,lid)}}
    const lang=o.lang||o.c.lang;let hd=(await db.where('holdings','printingId',pid)).find(x=>x.language===lang&&x.finish===o.fk&&x.condition===o.cond&&(x.locationId||null)===lid&&!x.deckId);
    hd=await db.put('holdings',hd?{...hd,quantity:hd.quantity+o.q}:{printingId:pid,language:lang,finish:o.fk,condition:o.cond,quantity:o.q,locationId:lid,note:o.note});
    if(o.date||o.unit!==''||o.store)await db.put('purchases',{holdingId:hd.id,date:o.date,qty:o.q,unitPrice:o.unit===''?null:+o.unit,totalAmount:o.unit===''?null:+o.unit*o.q,store:o.store,receiptId:null,note:'CSV取り込み'})}
    box.innerHTML=`<p>${ok.length}行を登録しました。<a href="#/">一覧を見る</a></p>`}catch(er){box.innerHTML=`<p class=err>${esc(er.message)}（途中までの登録は残っています。一覧で確認してください）</p>`}}};
 $('#dl').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),name=f.get('n').trim(),rows=parseDeck(f.get('t')),box=$('#dp'),cache=new Map();let i=0;
  for(const r of rows){box.textContent=`カードを特定中… ${++i}/${rows.length}`;if(r.err)continue;
   try{const k=r.name+'|'+(r.set||'')+'|'+(r.num||'');if(!cache.has(k)){let c=null,fb=false;if(r.set&&r.num)c=await sf(`/cards/${r.set.toLowerCase()}/${encodeURIComponent(r.num)}`);if(!c){c=JA.test(r.name)?await findByJa(r.name,''):await sf('/cards/named?exact='+encodeURIComponent(r.name));fb=!!(r.set&&r.num&&c)}cache.set(k,{c,fb})}r.c=cache.get(k).c;r.fb=cache.get(k).fb;if(!r.c)r.err='カード名が見つかりません（正式名称で入力してください）'}catch(er){r.err=er.message}}
  const ok=rows.filter(r=>!r.err),ng=rows.filter(r=>r.err);
  box.innerHTML=`<p>登録できる行 <b>${ok.length}</b>件（メイン${ok.filter(r=>!r.side).reduce((a,r)=>a+r.qty,0)}枚・サイド${ok.filter(r=>r.side).reduce((a,r)=>a+r.qty,0)}枚）/ 解釈できない行 <b class=err>${ng.length}</b>件</p>${ng.map(r=>`<p class=err>${esc(r.line)}：${esc(r.err)}</p>`).join('')}${ok.some(r=>r.fb)?'<p class=muted>セット・番号で版を特定できなかった行は、カード名の既定の版で登録します（版は後から変更できます）。</p>':''}${ok.length?'<button id=gd>デッキを作成する</button>':''}`;
  if(ok.length)$('#gd').onclick=async()=>{$('#gd').disabled=true;const dk=await db.put('decks',{name}),m=new Map();
   for(const r of ok){const oid=r.c.oracle_id||r.c.card_faces?.[0]?.oracle_id;{const ec=await db.get('cards',oid),ja=r.c.lang==='ja'?(r.c.printed_name||null):null;if(!ec)await db.put('cards',{id:oid,...cf(r.c),nameJa:ja});else if(!ec.nameJa&&ja)await db.put('cards',{...ec,nameJa:ja})}const k=oid+(r.side?'s':'m');m.set(k,{...(m.get(k)||{cardId:oid,board:r.side?'side':'main',sfId:r.c.id,setCode:r.fb?null:r.c.set,collectorNumber:r.fb?null:r.c.collector_number,img:r.c.image_uris?.small||r.c.card_faces?.[0]?.image_uris?.small||'',imgN:r.c.image_uris?.normal||r.c.card_faces?.[0]?.image_uris?.normal||''}),qty:(m.get(k)?.qty||0)+r.qty})}
   for(const v of m.values())await db.put('deckEntries',{deckId:dk.id,...v});location.hash='#/deck/'+dk.id}}}
