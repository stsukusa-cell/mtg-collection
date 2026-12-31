// フェーズ4：資産評価・売却・デッキ・ウィッシュリスト・価格推移グラフ
import * as db from './db.js';
import {pkey,addPrice,sfPrice,printingIn,sf,bulkSfPrices,fxEff,hareruyaUrl,wisdomUrl,hrMap} from './update.js';
import * as sp from './setpick.js';
const COL={W:'白',U:'青',B:'黒',R:'赤',G:'緑'},dt=t=>new Date(t).toLocaleString('ja-JP');
const lat=(PH,k)=>PH.filter(r=>r.key===k).sort((a,b)=>a.at.localeCompare(b.at)).at(-1);
const unitCost=ps=>{const k=ps.filter(y=>y.totalAmount!=null&&y.qty),q=k.reduce((a,y)=>a+y.qty,0);return q?k.reduce((a,y)=>a+y.totalAmount,0)/q:null};
const chart=(a,f)=>{if(a.length<2)return'';const W=320,H=90,ps=a.map(x=>x.price),mn=Math.min(...ps),mx=Math.max(...ps),r=mx-mn||1,t0=+new Date(a[0].at),t1=+new Date(a.at(-1).at),
 pt=a.map(x=>[(t1===t0?0:(new Date(x.at)-t0)/(t1-t0))*(W-20)+10,H-10-((x.price-mn)/r)*(H-20)]);
 return`<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:360px"><polyline fill="none" stroke="var(--ac)" stroke-width="2" points="${pt.map(p=>p.join(',')).join(' ')}"/>${pt.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--ac)"/>`).join('')}</svg><div class=muted>最小 ${f(mn)} / 最大 ${f(mx)}（${a[0].at.slice(0,10)}〜${a.at(-1).at.slice(0,10)}）</div>`};
// ---- 詳細画面に差し込む（価格推移・使用デッキ・売却）
export async function extraHtml(X,hd){const p=await db.get('printings',hd.printingId),sibs=(await db.where('holdings','printingId',hd.printingId)).filter(x=>sameGrp(x,hd)),pr=await db.where('priceHistory','printingId',hd.printingId),
 ser=k=>pr.filter(x=>x.key===pkey(hd,k)).sort((a,b)=>a.at.localeCompare(b.at)),sales=await db.where('sales','holdingId',hd.id),
 dk=new Map((await db.all('decks')).map(x=>[x.id,x.name])),us=(await db.all('deckEntries')).filter(e=>e.cardId===p.cardId&&dk.has(e.deckId));
 const cd=await db.get('cards',p.cardId),cap=(t,c)=>c?`<div class=muted><b>${t}</b></div>${c}`:'';
 const qc=k=>sibs.filter(x=>x.condition===k).reduce((a,x)=>a+x.quantity,0);
 const condPanel=`<form class=row id=cof>${X.COND.map(k=>`<label>${k}<input name=${k} type=number min=0 value=${qc(k)} style="width:5rem"></label>`).join('')}<button>状態別枚数を保存</button></form><p class=muted>同じ版・言語・仕様・保管場所の、状態ごとの所有枚数です。購入履歴は、各状態の詳細画面で記録します。${sibs.filter(x=>x.id!==hd.id&&x.quantity>0).map(x=>`<a href="#/h/${x.id}">${x.condition}の詳細へ</a>`).join(' / ')}</p>`;
 return`<h3>状態別の所有枚数</h3>${condPanel}<h3>カード情報</h3><form class=row id=jf><input name=j value="${X.esc(cd?.nameJa||'')}" placeholder="日本語名（手入力）" aria-label="日本語名"><button>日本語名を保存</button></form><div class=row><button type=button class=sub id=hd>晴れる屋のデッキ検索を開く（カード名をコピー）</button></div><h3>価格推移</h3>${cap('晴れる屋（円）',chart(ser('hareruya'),X.yen))||'<p class=muted>価格が2件以上たまるとグラフを表示します。</p>'}${cap('Scryfall参考（USD）',chart(ser('scryfall'),v=>'$'+v.toFixed(2)))}${cap('TCGplayer（USD）',chart(ser('tcgplayer'),v=>'$'+v.toFixed(2)))}
 <h3>使用デッキ</h3><p class=muted>${us.length?us.map(e=>`${X.esc(dk.get(e.deckId))}（${e.board==='side'?'サイド':'メイン'}×${e.qty}）`).join(' / '):'どのデッキにも入っていません'}</p>${dk.size?`<form class=row id=dkf><select name=deck aria-label="デッキ">${[...dk].map(([i,n])=>`<option value="${i}">${X.esc(n)}</option>`).join('')}</select><select name=board aria-label="区分"><option value=main>メイン</option><option value=side>サイド</option></select><input name=q type=number min=1 value=${hd.quantity||1} aria-label="枚数" style="width:5rem"><button>デッキに追加</button></form>`:'<p class=muted>デッキを作成すると、ここからデッキに追加できます。</p>'}
 <h3>売却・譲渡</h3>${sales.length?`<table><tr><th>日付<th>数量<th>金額<th>売却先<th>状態<th>実現損益<th></tr>${sales.map(s=>`<tr><td>${X.esc(s.date||'-')}<td>${s.qty}<td>${X.yen(s.amount)}<td>${X.esc(s.buyer||'-')}<td>${s.condition}<td>${s.unitCost!=null?X.yen(Math.round(s.amount-s.unitCost*s.qty)):'不明'}<td><button class=sub data-es=${s.id}>編集</button> <button class=del data-us=${s.id}>取り消し</button></tr>`).join('')}</table>`:''}
 ${hd.quantity>0?`<form class=f id=sf2><b class=wide>売却・譲渡を記録</b><label>売却日<input name=date type=date value="${new Date().toISOString().slice(0,10)}"></label><label>数量<input name=qty type=number min=1 max=${hd.quantity} value=1 required></label><label>売却金額（円・譲渡は0）<input name=amount type=number min=0 required></label><label>売却先<input name=buyer></label><label>売却時の状態<select name=cond>${X.COND.map(c=>`<option${c===hd.condition?' selected':''}>${c}</option>`).join('')}</select></label><label class=wide>備考<input name=note></label><button class=wide>売却を記録</button></form>`:'<p class=muted>所有枚数が0枚です。</p>'}`}
export async function saleBind(X,hd,redraw){const p=await db.get('printings',hd.printingId),jf=X.$('#jf'),c0=await db.get('cards',p.cardId),hb=X.$('#hd');
 if(hb)hb.onclick=()=>{open('https://www.hareruyamtg.com/ja/deck/','_blank','noopener');navigator.clipboard?.writeText(c0?.nameJa||c0?.nameEn||'').catch(()=>{})};
 if(jf)jf.onsubmit=async e=>{e.preventDefault();const c=await db.get('cards',p.cardId);await db.put('cards',{...c,nameJa:new FormData(jf).get('j').trim()||null});redraw(hd.id)};
 X.app.querySelectorAll('[data-us]').forEach(b=>b.onclick=async()=>{const s=await db.get('sales',b.dataset.us);
  if(!confirm(`${s.date||''}の売却（${s.qty}枚・${X.yen(s.amount)}）を取り消し、所有枚数を${s.qty}枚戻します。よろしいですか？`))return;
  await db.remove('sales',s.id);const h=await db.get('holdings',hd.id);await db.put('holdings',{...h,quantity:h.quantity+s.qty});redraw(hd.id)});
 X.app.querySelectorAll('[data-es]').forEach(b=>b.onclick=async()=>{const s=await db.get('sales',b.dataset.es);X.$('#esf')?.remove();const fm=document.createElement('form');fm.className='f';fm.id='esf';
  fm.innerHTML=`<b class=wide>売却記録を編集</b><label>売却日<input name=date type=date value="${X.esc(s.date)}"></label><label>数量<input name=qty type=number min=1 value=${s.qty} required></label><label>売却金額（円）<input name=amount type=number min=0 value=${s.amount} required></label><label>売却先<input name=buyer value="${X.esc(s.buyer)}"></label><label>売却時の状態<select name=cond>${X.COND.map(c=>`<option${c===s.condition?' selected':''}>${c}</option>`).join('')}</select></label><label class=wide>備考<input name=note value="${X.esc(s.note)}"></label><button>変更を保存</button><button type=button class=sub id=esc2>キャンセル</button>`;
  b.closest('table').after(fm);X.$('#esc2').onclick=()=>fm.remove();
  fm.onsubmit=async e=>{e.preventDefault();const d=new FormData(fm),q=+d.get('qty'),h=await db.get('holdings',hd.id),avail=h.quantity+s.qty;
   if(!(q>=1&&q<=avail))return alert('数量は1〜'+avail+'の範囲で入力してください。');
   await db.put('sales',{...s,date:d.get('date'),qty:q,amount:+d.get('amount'),buyer:d.get('buyer'),condition:d.get('cond'),note:d.get('note')});
   await db.put('holdings',{...h,quantity:avail-q});redraw(hd.id)}});
 const cof=X.$('#cof');if(cof)cof.onsubmit=async e=>{e.preventDefault();const d=new FormData(cof),sb=(await db.where('holdings','printingId',hd.printingId)).filter(x=>sameGrp(x,hd));
  for(const k of X.COND){const n=Math.max(0,parseInt(d.get(k))||0),es=sb.filter(x=>x.condition===k);
   if(es.length){if(es.reduce((a,x)=>a+x.quantity,0)!==n){await db.put('holdings',{...es[0],quantity:n});for(const o of es.slice(1))if(o.quantity)await db.put('holdings',{...o,quantity:0})}}
   else if(n>0)await db.put('holdings',{printingId:hd.printingId,language:hd.language,finish:hd.finish,condition:k,quantity:n,locationId:hd.locationId||null,deckId:hd.deckId||null,deckBoard:hd.deckBoard||null,note:''})}
  redraw(hd.id)};
 const df=X.$('#dkf');if(df)df.onsubmit=async e=>{e.preventDefault();const d=new FormData(df);await addToDeck(d.get('deck'),p.cardId,d.get('board'),+d.get('q')||1);redraw(hd.id)};
 const f=X.$('#sf2');if(!f)return;f.onsubmit=async e=>{e.preventDefault();const d=new FormData(f),q=+d.get('qty');
 if(q<1||q>hd.quantity)return alert('売却数量は1〜'+hd.quantity+'の範囲で入力してください。');
 if(!confirm(`${q}枚の売却を記録し、所有枚数を${hd.quantity-q}枚にします。購入履歴は残ります。よろしいですか？`))return;
 await db.put('sales',{holdingId:hd.id,printingId:hd.printingId,date:d.get('date'),qty:q,amount:+d.get('amount'),buyer:d.get('buyer'),condition:d.get('cond'),note:d.get('note'),unitCost:unitCost(await db.where('purchases','holdingId',hd.id))});
 await db.put('holdings',{...(await db.get('holdings',hd.id)),quantity:hd.quantity-q});redraw(hd.id)}}
// ---- 資産評価
export async function val(X){const{h,P,C,S,pu,L}=await X.load(),PH=await db.all('priceHistory'),sales=await db.all('sales'),fx=(await fxEff())?.eff;
 const rows=h.filter(x=>x.quantity>0).map(x=>{const p=P.get(x.printingId),c=C.get(p?.cardId),ps=pu.filter(y=>y.holdingId===x.id),u=unitCost(ps),hp=lat(PH,pkey(x,'hareruya')),sp=lat(PH,pkey(x,'scryfall')),tp=lat(PH,pkey(x,'tcgplayer'));
  return{x,p,c,cost:ps.some(y=>y.totalAmount!=null)?ps.reduce((a,y)=>a+(y.totalAmount||0),0):null,now:u!=null?u*x.quantity:null,v:hp?hp.price*x.quantity:null,sv:sp&&fx?sp.price*fx*x.quantity:null,tv:tp&&fx?tp.price*fx*x.quantity:null}}).filter(r=>r.p&&r.c);
 const sum=(a,f)=>a.reduce((t,r)=>t+f(r),0),pri=rows.filter(r=>r.v!=null),both=pri.filter(r=>r.now!=null),unk=rows.length-pri.length;
 const grp=f=>{const g=new Map();for(const r of rows){const k=f(r);const o=g.get(k)||{n:0,v:0,u:0};o.n+=r.x.quantity;if(r.v!=null)o.v+=r.v;else o.u++;g.set(k,o)}return[...g].sort((a,b)=>b[1].v-a[1].v)};
 const tb=(t,g)=>`<h3>${t}</h3><table><tr><th>区分<th>枚数<th>晴れる屋評価額<th>評価額不明</tr>${g.map(([k,o])=>`<tr><td>${X.esc(k)}<td>${o.n}<td>${X.yen(o.v)}<td>${o.u?o.u+'件':'-'}</tr>`).join('')}</table>`;
 const gp=f=>{const g=new Map();for(const y of pu){if(y.totalAmount==null)continue;const k=f(y);g.set(k,(g.get(k)||0)+y.totalAmount)}return[...g].sort((a,b)=>b[0].localeCompare(a[0]))};
 const tp=(t,g)=>`<h3>${t}</h3><table>${g.map(([k,v])=>`<tr><td>${X.esc(k)}<td>${X.yen(v)}</tr>`).join('')||'<tr><td>データなし</tr>'}</table>`;
 const sk=sales.filter(s=>s.unitCost!=null),rl=sum(sk,s=>s.amount-s.unitCost*s.qty);
 X.app.innerHTML=`<h2>資産評価</h2><p class=muted>晴れる屋の価格は<b>販売価格</b>であり、買取価格や実際に売れる金額ではありません。価格が未記録のカードは「不明」とし、0円としては集計しません。</p>
 <table><tr><td>購入総額（記録があるもの）<td>${X.yen(sum(rows.filter(r=>r.cost!=null),r=>r.cost))}</tr><tr><td>参考評価額（晴れる屋・価格記録あり${pri.length}件）<td>${X.yen(sum(pri,r=>r.v))}</tr>
 <tr><td>評価額が不明のカード<td>${unk}件</tr><tr><td>差額（購入額・価格とも記録がある${both.length}件、現在枚数ベース）<td>${X.yen(Math.round(sum(both,r=>r.v-r.now)))}</tr>
 <tr><td>参考：Scryfall価格の円換算（${fx?'手数料込みレート'+fx.toFixed(2):'為替未設定'}）<td>${fx?X.yen(Math.round(sum(rows.filter(r=>r.sv!=null),r=>r.sv))):'-'}</tr>
 <tr><td>参考：TCGplayer価格の円換算（記録${rows.filter(r=>r.tv!=null).length}件）<td>${fx?X.yen(Math.round(sum(rows.filter(r=>r.tv!=null),r=>r.tv))):'-'}</tr>
 <tr><td>実現損益（売却${sales.length}件、購入額が分かる${sk.length}件）<td>${X.yen(Math.round(rl))}</tr></table>
 ${tb('セット別',grp(r=>`${r.p.setCode.toUpperCase()} ${(S.get(r.p.setId)?.name||'')}`))}${tb('色別',grp(r=>{const c=r.c.colors||[];return c.length>1?'多色':c.length?COL[c[0]]||c[0]:'無色'}))}${tb('保管場所別',grp(r=>L.get(r.x.locationId)?.name||'未設定'))}
 ${tp('月別購入金額',gp(y=>(y.date||'日付なし').slice(0,7)))}${tp('購入店舗別',gp(y=>y.store||'店舗未記録'))}`}
// ---- デッキ
// デッキの金額：単価は「費用シミュレーションで入力した金額」→「記録済みの晴れる屋価格（NM優先）」の順に使う。価格がないカードは「不明」とし、0円では計算しない
async function deckTotals(deckId,pre){const ents=(pre?.ents||await db.all('deckEntries')).filter(e=>e.deckId===deckId),hold=pre?.hold||await db.all('holdings'),pr=pre?.pr||await db.all('printings'),PH=pre?.PH||await db.all('priceHistory');
 const cardOf=new Map(pr.map(p=>[p.id,p.cardId])),own=new Map(),rec=new Map();
 for(const h of hold){const c=cardOf.get(h.printingId);if(c)own.set(c,(own.get(c)||0)+h.quantity)}
 for(const x of PH){if(x.source!=='hareruya')continue;const c=cardOf.get(x.printingId);if(!c)continue;const cur=rec.get(c),nmx=x.condition==='NM';if(!cur||(nmx&&cur.condition!=='NM')||(nmx===(cur.condition==='NM')&&x.at>cur.at))rec.set(c,x)}
 const g=new Map();for(const e of ents){const o=g.get(e.cardId)||{need:0,sim:null,main:0,side:0};o.need+=e.qty;if(e.board==='side')o.side+=e.qty;else o.main+=e.qty;if(e.simPrice!=null)o.sim=e.simPrice;g.set(e.cardId,o)}
 const t={main:0,side:0,all:0,buy:0,unk:0,priced:0,cards:g.size};
 for(const[c,o]of g){t.main+=o.main;t.side+=o.side;const price=o.sim??rec.get(c)?.price??null;if(price==null){t.unk++;continue}t.priced++;t.all+=o.need*price;t.buy+=Math.max(0,o.need-(own.get(c)||0))*price}
 return t}
const sumHtml=(t,yen)=>t.priced?`<b>デッキ金額 ${yen(t.all)}</b>（全体）　<b>不足分 ${yen(t.buy)}</b>${t.unk?`<br><span class=err>価格が未入力の${t.unk}種類は、含まれていません</span>`:''}`:`<span class=muted>金額は未入力です（「費用シミュレーション」で単価を入力すると表示されます）</span>`;
let DEDIT=false;
export async function deck(X,id){const app=X.app;
 if(!id){const d=await db.all('decks'),pre={ents:await db.all('deckEntries'),hold:await db.all('holdings'),pr:await db.all('printings'),PH:await db.all('priceHistory')},ts=await Promise.all(d.map(x=>deckTotals(x.id,pre)));
  app.innerHTML=`<h2>デッキ</h2>${d.map((x,i)=>`<a class=item href="#/deck/${x.id}" style="grid-template-columns:1fr"><div><b>${X.esc(x.name)}</b><br><span class=muted>メイン${ts[i].main}枚・サイド${ts[i].side}枚</span><br>${ts[i].priced?`<span>金額 <b>${X.yen(ts[i].all)}</b>　不足分 <b>${X.yen(ts[i].buy)}</b></span>${ts[i].unk?`<br><span class=muted>（価格未入力${ts[i].unk}種類は含まず）</span>`:''}`:'<span class=muted>金額：未入力</span>'}</div></a>`).join('')||'<p class=muted>デッキはまだありません。</p>'}<form class=row id=df><input name=n required placeholder="デッキ名"><button>デッキを作成</button></form><p><a href="https://www.hareruyamtg.com/ja/deck/" target=_blank rel=noopener>晴れる屋のデッキ検索（新しいタブ）</a> ・ <a href="https://deck.hareruyamtg.com/" target=_blank rel=noopener>晴れる屋のデッキ構築</a></p>`;
  X.$('#df').onsubmit=async e=>{e.preventDefault();location.hash='#/deck/'+(await db.put('decks',{name:new FormData(e.target).get('n').trim()})).id};return}
 const dk=await db.get('decks',id),{h,P,C}=await X.load(),all=(await db.all('deckEntries')),mine=all.filter(e=>e.deckId===id),own=new Map(),used=new Map();
 for(const x of h){const k=P.get(x.printingId)?.cardId;own.set(k,(own.get(k)||0)+x.quantity)}for(const e of all)used.set(e.cardId,(used.get(e.cardId)||0)+e.qty);
 const nm=k=>{const c=C.get(k);return c?c.nameJa||c.nameEn:k};
 let dvm='i';try{dvm=localStorage.getItem('dvm')||'i'}catch{}
 const TGO=['クリーチャー','プレインズウォーカー','バトル','インスタント','ソーサリー','アーティファクト','エンチャント','土地','その他'],TGM=[['土地',/Land/],['クリーチャー',/Creature/],['プレインズウォーカー',/Planeswalker/],['バトル',/Battle/],['インスタント',/Instant/],['ソーサリー',/Sorcery/],['アーティファクト',/Artifact/],['エンチャント',/Enchantment/]];
 const tgOf=c=>{const t=c?.typeLine||'';for(const[n,re]of TGM)if(re.test(t))return n;return'その他'};
 const imgBy=new Map();for(const p of P.values())if(!imgBy.has(p.cardId)&&(p.imgNormal||p.imgSmall))imgBy.set(p.cardId,p.imgNormal||p.imgSmall);
 const merged=b=>{const g=new Map();for(const e of mine.filter(x=>x.board===b)){const o=g.get(e.cardId)||{cardId:e.cardId,qty:0,first:e,linked:false,img:null};o.qty+=e.qty;o.linked=o.linked||!!e.holdingId;o.img=o.img||e.imgN||e.img||null;if(!o.sfId&&e.sfId)o.sfId=e.sfId;g.set(e.cardId,o)}return[...g.values()].map(o=>({...o,img:o.img||imgBy.get(o.cardId)||null}))};
 const warn=r=>used.get(r.cardId)>(own.get(r.cardId)||0),cap=r=>`所有 ${own.get(r.cardId)||0}${r.linked?'（保管場所）':''}${warn(r)?' <span class=err>所有枚数を超えています</span>':''}`;
 const acts=r=>`<span class=step><button class="sub sm" data-dm=${r.first.id} aria-label="1枚減らす">−</button><b>${r.qty}</b><button class="sub sm" data-dp=${r.first.id} aria-label="1枚増やす">＋</button></span><button class="sub sm" data-rg=${r.first.id}>所有登録</button> <button class="sub sm" data-rw=${r.first.id} title="ほしい物リストに登録">ほしい物</button> <button class="del sm" data-re=${r.first.id}>外す</button>`;
 const tile=r=>`<div class="tile${DEDIT&&warn(r)?' warn':''}"><div class=timg>${r.img?`<img src="${X.esc(r.img)}" alt="${X.esc(nm(r.cardId))}" loading=lazy data-card="${r.cardId}">`:`<div class=noimg data-card="${r.cardId}">${X.esc(nm(r.cardId))}</div>`}<span class=bdg>×${r.qty}</span></div><div class=tcap><span class=tn>${X.esc(nm(r.cardId))}</span>${DEDIT?`<span class=muted>${cap(r)}</span>`:''}</div>${DEDIT?`<div class=tact>${acts(r)}</div>`:''}</div>`;
 const section=(b,label)=>{const rows=merged(b);if(!rows.length)return'';const total=rows.reduce((t,r)=>t+r.qty,0),gs=TGO.map(n=>[n,rows.filter(r=>tgOf(C.get(r.cardId))===n).sort((a,c)=>nm(a.cardId).localeCompare(nm(c.cardId)))]).filter(a=>a[1].length),sub=rs=>rs.reduce((t,r)=>t+r.qty,0);
  if(dvm==='t')return`<h3>${label}（${total}枚）</h3><table><tr><th>カード<th>枚数${DEDIT?'<th>所有・使用状況<th>':''}</tr>${gs.map(([n,rs])=>`<tr class=tgr><th colspan=${DEDIT?4:2}>${n}（${sub(rs)}）</tr>`+rs.map(r=>`<tr><td>${X.esc(nm(r.cardId))}<td>${r.qty}${DEDIT?`<td>${cap(r)}・全デッキ使用計 ${used.get(r.cardId)}<td>${acts(r)}`:''}</tr>`).join('')).join('')}</table>`;
  return`<h3>${label}（${total}枚）</h3>`+gs.map(([n,rs])=>`<h4 class=tg>${n}（${sub(rs)}）</h4><div class="dgrid${DEDIT?' ed':''}">${rs.map(tile).join('')}</div>`).join('')};
 app.innerHTML=`<h2>${X.esc(dk.name)}</h2><p id=dsum class=dsum></p><div class=row><label>表示 <select id=dvm aria-label="デッキの表示形式"><option value=i>カード画像（イラスト）</option><option value=t>文字リスト</option></select></label><button type=button class=sub id=dem>${DEDIT?'編集を終了':'編集'}</button><button type=button class=sub id=mtgo>MTGO用リスト出力</button><button type=button class=sub id=simb>費用シミュレーション</button></div><div id=mtp class=f hidden><label class=wide>形式<select id=mtf><option value=b>MTGO形式（サイドボードは空行で区切る）</option><option value=s>サイドボードに「SB:」を付ける形式</option></select></label><label class=wide>デッキリスト（英語名）<textarea id=mtt rows=12 readonly></textarea></label><div class=row><button type=button id=mtc>コピー</button><button type=button class=sub id=mtd>テキストファイル(.txt)で保存</button><span id=mts class=muted></span></div><p class=muted wide>カード名は英語の正式名称で出力します。MTGOに存在しないカード（アリーナ限定のカードなど）が含まれていると、取り込み時にエラーになることがあります。</p></div><div id=simp hidden></div>${section('main','メイン')}${section('side','サイドボード')}${mine.length?'':'<p class=muted>カードがありません。</p>'}
 <div ${DEDIT?'':'hidden'}><div class=row><button class=sub id=rgb>不足分をまとめて所有登録…</button><button class=sub id=rwb>不足分をまとめてほしい物に登録…</button></div><div id=rgp></div>
 <form class=f id=ef><label>カード（所有しているもの）<select name=c>${[...own.keys()].filter(k=>C.get(k)).sort((a,b)=>nm(a).localeCompare(nm(b))).map(k=>`<option value="${k}">${X.esc(nm(k))}（所有${own.get(k)}）</option>`).join('')}</select></label><label>区分<select name=b><option value=main>メイン</option><option value=side>サイド</option></select></label><label>枚数<input name=q type=number min=1 value=1></label><button>デッキに追加</button></form>
 <button class=del id=dd>このデッキを削除</button><p class=muted>デッキから外しても、所有カードの枚数は変わりません。</p></div><p><a href="https://www.hareruyamtg.com/ja/deck/" target=_blank rel=noopener>晴れる屋のデッキ検索（新しいタブ）</a></p>`;
 const mtgoText=sb=>{const nmE=r=>C.get(r.cardId)?.nameEn||nm(r.cardId),ord=rows=>TGO.flatMap(n=>rows.filter(r=>tgOf(C.get(r.cardId))===n).sort((a,c)=>nmE(a).localeCompare(nmE(c)))),ln=r=>`${r.qty} ${nmE(r)}`,m=ord(merged('main')).map(ln),sd=ord(merged('side')).map(ln);
  return(sb?[...m,...sd.map(l=>'SB: '+l)]:[...m,...(sd.length?['',...sd]:[])]).join('\r\n')+'\r\n'};
 X.$('#dem').onclick=()=>{DEDIT=!DEDIT;deck(X,id)};
 // ---- 費用シミュレーション：晴れる屋の価格は、利用者が入力した金額（または記録済みの価格）で計算する
 const simRows=()=>{const g=new Map();for(const b of['main','side'])for(const r of merged(b)){const o=g.get(r.cardId)||{cardId:r.cardId,need:0,sfId:null,setCode:null,collectorNumber:null};o.need+=r.qty;if(!o.sfId&&r.sfId)Object.assign(o,{sfId:r.sfId,setCode:r.setCode,collectorNumber:r.collectorNumber});g.set(r.cardId,o)}
  return[...g.values()].map(o=>({...o,own:own.get(o.cardId)||0,buy:Math.max(0,o.need-(own.get(o.cardId)||0)),sim:(mine.find(e=>e.cardId===o.cardId&&e.simPrice!=null)||{}).simPrice??null})).sort((a,b)=>nm(a.cardId).localeCompare(nm(b.cardId)))};
 const openSim=async()=>{const box=X.$('#simp');box.hidden=false;const rows=simRows();
  if(!rows.length){box.innerHTML='<p class=muted>デッキにカードがありません。</p>';return}
  const PH=await db.all('priceHistory'),FXe=await fxEff(),HM=await hrMap(),last=a=>a.sort((x,y)=>x.at.localeCompare(y.at)).at(-1);
  const hrRec=cid=>{const ids=new Set([...P.values()].filter(p=>p.cardId===cid).map(p=>p.id)),rs=PH.filter(x=>x.source==='hareruya'&&ids.has(x.printingId));return last(rs.filter(x=>x.condition==='NM'))||last(rs)||null};
  const sfRec=r=>r.sfId?last(PH.filter(x=>x.key===pkey({printingId:r.sfId,finish:'nonfoil'},'scryfall'))):null;
  const yen=X.yen;
  box.innerHTML=`<div class=f><label class=wide>計算の対象<select id=simm><option value=b>不足分のみ（必要枚数 − 所有枚数）</option><option value=a>デッキ全体（必要枚数）</option></select></label>
   <div class=wide><table><tr><th>カード<th>単価（円）<th>小計</tr>${rows.map(r=>{const rec=hrRec(r.cardId),sf=sfRec(r),v=r.sim??rec?.price??'',link=hareruyaUrl(C.get(r.cardId),{setCode:r.setCode,collectorNumber:r.collectorNumber},{language:'ja',finish:'nonfoil'},r.setCode?'ver':'name',HM);
    return`<tr data-c="${r.cardId}" data-need=${r.need} data-buy=${r.buy} data-sf="${sf&&FXe?Math.round(sf.price*FXe.eff):''}"><td>${X.esc(nm(r.cardId))} <span class=lk><a href="${X.esc(link)}" target=_blank rel=noopener title="晴れる屋で検索">晴</a></span><br><span class=muted>必要${r.need}・所有${r.own}・購入${r.buy}${sf?'・Scryfall参考 '+(FXe?yen(Math.round(sf.price*FXe.eff)):'$'+sf.price.toFixed(2)):''}${r.sim==null&&rec?'・記録済みの価格を使用':''}</span><td><input type=number min=0 step=1 inputmode=numeric style="width:6rem" data-sp="${r.cardId}" value="${v}" aria-label="${X.esc(nm(r.cardId))}の単価"><td class=st>—</tr>`}).join('')}</table></div>
   <p class=wide id=simt></p>
   <div class="row wide"><button type=button class=sub id=simsf>Scryfall参考価格を取得</button><span id=simss class=muted></span></div>
   <p class="muted wide">晴れる屋の価格は、自動では取得できません（API・規約の都合）。各カードの「晴」リンクで確認した販売価格を、単価に入力してください。<b>未入力のカードは、0円ではなく「不明」として、合計に含めません。</b>Scryfall参考は、別の目安です（晴れる屋の価格とは別に集計します）。</p></div>`;
  const calc=()=>{const mm=X.$('#simm');if(!mm)return;let sum=0,ref=0,known=0,unk=0,refN=0;const mode=mm.value;
   box.querySelectorAll('tr[data-c]').forEach(tr=>{const q=+(mode==='a'?tr.dataset.need:tr.dataset.buy),inp=tr.querySelector('input'),st=tr.querySelector('.st');
    if(inp.value!==''){const t=q*(+inp.value);st.textContent=q?yen(t):'—';sum+=t;if(q)known++}else{st.textContent=q?'不明':'—';if(q)unk++}
    if(tr.dataset.sf!==''&&q){ref+=q*(+tr.dataset.sf);refN++}});
   X.$('#simt').innerHTML=`<b>晴れる屋価格での合計： ${yen(sum)}</b>（価格のある${known}種類）${unk?`<br><span class=err>価格が未入力の${unk}種類は、合計に含まれていません。</span>`:''}${refN?`<br><span class=muted>参考：Scryfall価格（円換算）での合計 ${yen(ref)}（${refN}種類）</span>`:''}`};
  X.$('#simm').onchange=calc;
  box.oninput=e=>{if(e.target.dataset.sp!==undefined)calc()};
  box.onchange=async e=>{const cid=e.target.dataset.sp;if(cid===undefined)return;const v=e.target.value===''?null:Math.max(0,+e.target.value);for(const en of mine.filter(x=>x.cardId===cid))await db.putRaw('deckEntries',{...en,simPrice:v});calc();refreshSum()};
  X.$('#simsf').onclick=async()=>{const b=X.$('#simsf');b.disabled=true;try{const r=await bulkSfPrices(rows.filter(x=>x.sfId).map(x=>({printingId:x.sfId,finish:'nonfoil'})),t=>X.$('#simss').textContent=t);await openSim();X.$('#simss').textContent=`取得 ${r.ok}件 / スキップ ${r.skip}件 / 価格なし ${r.none}件`}catch(er){X.$('#simss').textContent=er.message;b.disabled=false}};
  calc()};
 X.$('#simb').onclick=()=>{const b=X.$('#simp');if(b.hidden)openSim();else b.hidden=true};
 let cur='';const mtt=X.$('#mtt'),fill=()=>{cur=mtgoText(X.$('#mtf').value==='s');mtt.value=cur};
 X.$('#mtgo').onclick=()=>{const p=X.$('#mtp');p.hidden=!p.hidden;if(!p.hidden)fill()};X.$('#mtf').onchange=fill;
 X.$('#mtc').onclick=async()=>{fill();try{await navigator.clipboard.writeText(cur)}catch{mtt.removeAttribute('readonly');mtt.select();document.execCommand('copy');mtt.setAttribute('readonly','')}X.$('#mts').textContent='コピーしました'};
 X.$('#mtd').onclick=()=>{fill();const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([cur],{type:'text/plain;charset=utf-8'}));a.download=(dk.name.replace(/[\\/:*?"<>|]/g,'_')||'deck')+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)};
 const refreshSum=async()=>{const el=X.$('#dsum');if(el)el.innerHTML=sumHtml(await deckTotals(id),X.yen)};refreshSum();
 X.$('#dvm').value=dvm;X.$('#dvm').onchange=e=>{try{localStorage.setItem('dvm',e.target.value)}catch{}deck(X,id)};
 if(dvm==='i')fillImages(X,[...merged('main'),...merged('side')].filter(r=>!r.img&&r.sfId),mine);
 X.$('#ef').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);if(!f.get('c'))return;await db.put('deckEntries',{deckId:id,cardId:f.get('c'),board:f.get('b'),qty:+f.get('q')});deck(X,id)};
 const wq=new Map();for(const x of await db.all('wishlist')){const k=P.get(x.printingId)?.cardId;wq.set(k,(wq.get(k)||0)+(x.qty||1))}
 const rowsOf=(es,m)=>{const g=new Map();for(const e of es){const o=g.get(e.cardId)||{...e,qty:0};o.qty+=e.qty;if(!o.sfId&&e.sfId)Object.assign(o,{sfId:e.sfId,setCode:e.setCode,collectorNumber:e.collectorNumber});g.set(e.cardId,o)}
  return[...g.values()].map(o=>{const sh=o.qty-(own.get(o.cardId)||0)-(m==='wish'?wq.get(o.cardId)||0:0);return{...o,qty:Math.max(1,sh),short:sh}})};
 const openRow=(btn,rows,mode)=>{X.$('#rgrow')?.remove();X.$('#rgp').innerHTML='';const tr=btn.closest('tr'),gd=btn.closest('.dgrid'),n=document.createElement(tr?'tr':'div');n.id='rgrow';
  n.innerHTML=tr?'<td colspan=6><div id=rgh></div></td>':'<div id=rgh></div>';(tr||gd).after(n);regPanel(X,id,rows,C,mode,X.$('#rgh'));n.scrollIntoView({block:'nearest',behavior:'smooth'})};
 X.$('#rgb').onclick=()=>{X.$('#rgrow')?.remove();regPanel(X,id,rowsOf(mine).filter(r=>r.short>0),C)};
 X.$('#rwb').onclick=()=>{X.$('#rgrow')?.remove();regPanel(X,id,rowsOf(mine,'wish').filter(r=>r.short>0),C,'wish')};
 app.onclick=async e=>{const dd=e.target.dataset.dp||e.target.dataset.dm;
  if(dd){const en=mine.find(x=>x.id===dd),man=mine.filter(x=>x.cardId===en.cardId&&x.board===en.board).find(x=>!x.holdingId),y=scrollY;
   if(e.target.dataset.dp)await db.put('deckEntries',man?{...man,qty:man.qty+1}:{deckId:id,cardId:en.cardId,board:en.board,qty:1,sfId:en.sfId,setCode:en.setCode,collectorNumber:en.collectorNumber,img:en.img,imgN:en.imgN});
   else if(man){if(man.qty>1)await db.put('deckEntries',{...man,qty:man.qty-1});else await db.remove('deckEntries',man.id)}
   else return alert('この枚数は、所有カードの「保管場所」がデッキになっている分です。所有カードの詳細画面で、枚数または保管場所を変更してください。');
   await deck(X,id);scrollTo(0,y);return}
  const w=e.target.dataset.rw;if(w){const en=mine.find(x=>x.id===w);return openRow(e.target,rowsOf(mine.filter(x=>x.cardId===en.cardId),'wish'),'wish')}const g=e.target.dataset.rg;if(g){const en=mine.find(x=>x.id===g);return openRow(e.target,rowsOf(mine.filter(x=>x.cardId===en.cardId)),'own')}const r=e.target.dataset.re;if(r){const en=await db.get('deckEntries',r);for(const x of mine.filter(y=>y.cardId===en.cardId&&y.board===en.board)){const hh=x.holdingId&&await db.get('holdings',x.holdingId);if(hh&&hh.deckId)await db.put('holdings',{...hh,deckId:null,deckBoard:null});await db.remove('deckEntries',x.id)}deck(X,id)}};
 X.$('#dd').onclick=async()=>{if(confirm('デッキを削除します（所有カードには影響しません）。よろしいですか？')){for(const hh of await db.all('holdings'))if(hh.deckId===id)await db.put('holdings',{...hh,deckId:null,deckBoard:null});for(const e of mine)await db.remove('deckEntries',e.id);await db.remove('decks',id);location.hash='#/deck'}}}
// ---- ウィッシュリスト
export async function wish(X){const{P,C}=await X.load(),w=(await db.all('wishlist')),PH=await db.all('priceHistory'),fxe=await fxEff(),HM=await hrMap();let found=[];let wvm='n';try{wvm=localStorage.getItem('wvm')||'n'}catch{}
 X.app.innerHTML=`<h2>ほしい物リスト</h2><div class=row><select id=wvm aria-label="表示形式"><option value=n>標準（イラストつき）</option><option value=t>テキストのみ（イラストなし）</option></select><button type=button class=sub id=wsa>Scryfall価格を一括取得</button><button type=button class=sub id=wsx hidden>中止</button><span id=wss class=muted></span></div>${grouped(w.filter(x=>C.get(P.get(x.printingId)?.cardId)),x=>C.get(P.get(x.printingId).cardId),x=>x.qty||1,x=>{const p=P.get(x.printingId),c=C.get(p?.cardId),a=lat(PH,pkey(x,'hareruya')),t=lat(PH,pkey(x,'tcgplayer')),s=lat(PH,pkey(x,'scryfall')),nm=c?.nameEn||'',tl=(p&&p.lang===x.language&&p.tcgUri)||'https://www.tcgplayer.com/search/magic/product?q='+encodeURIComponent(nm),hl=hareruyaUrl(c,p,x,'ver',HM),hn=hareruyaUrl(c,p,x,'name'),wg=wisdomUrl(c),fu=(r,cur)=>r?(cur==='USD'?'$'+r.price.toFixed(2):X.yen(r.price))+'（'+r.at.slice(0,10)+'）':'未記録',fs=r=>r?'$'+r.price.toFixed(2)+(fxe?'（約'+X.yen(Math.round(r.price*fxe.eff))+'）':'')+'（'+r.at.slice(0,10)+'）':'未記録';if(wvm==='t')return`<div class="item t wi"><span><b>${X.esc(c?.nameJa||p?.printedName||c?.nameEn)}</b> <span class=muted>${p?.setCode.toUpperCase()} #${p?.collectorNumber}・${X.LN(x.language)}・${x.condition}・${X.FIN[x.finish]}・希望${x.qty||1}枚${x.targetPrice!=null?'・希望価格 '+X.yen(x.targetPrice):''}・晴れる屋 ${a?X.yen(a.price):'未記録'}・Scryfall ${s?'$'+s.price.toFixed(2)+(fxe?'（約'+X.yen(Math.round(s.price*fxe.eff))+'）':''):'未記録'}${x.note?'・'+X.esc(x.note):''}</span></span><span class=wa><a href="${X.esc(hl)}" target=_blank rel=noopener>晴れる屋</a> <a href="${X.esc(wg)}" target=_blank rel=noopener>WG</a> <a href="${X.esc(tl)}" target=_blank rel=noopener>TCG</a> <button class=sub data-pr=${x.id}>価格</button> <button data-bt=${x.id}>購入済み</button> <button class=sub data-ew=${x.id}>編集</button> <button class=del data-dw=${x.id}>削除</button></span></div>`;
  return`<div class="item wi"><img src="${X.esc(p?.imgSmall)}" alt=""><div class=wb><div class=wh><b>${X.esc(c?.nameJa||p?.printedName||c?.nameEn)}</b><span class=muted>${p?.setCode.toUpperCase()} #${p?.collectorNumber}・${X.LN(x.language)}・${x.condition}・${X.FIN[x.finish]}</span></div>
  <dl class=meta><dt>希望<dd>${x.qty||1}枚${x.targetPrice!=null?'・'+X.yen(x.targetPrice):''}${x.note?'・'+X.esc(x.note):''}<dt>晴れる屋<dd>${a?X.yen(a.price)+'（'+a.at.slice(0,10)+'）':'未記録'}<dt>TCGplayer<dd>${fu(t,'USD')}<dt>Scryfall<dd>${fs(s)}</dl>
  <div class=lks><a href="${X.esc(hl)}" target=_blank rel=noopener>晴れる屋で検索（この版）</a><a href="${X.esc(hn)}" target=_blank rel=noopener>名前のみ</a><a href="${X.esc(wg)}" target=_blank rel=noopener>Wisdom Guild</a><a href="${X.esc(tl)}" target=_blank rel=noopener>TCGplayer</a></div>
  <div class=wact><button class=sub data-pr=${x.id}>価格を記録</button><button class=sub data-sp=${x.id}>Scryfall価格を取得</button><button class=wide data-bt=${x.id}>購入済みにして所有カードへ</button><button class=sub data-ew=${x.id}>編集</button><button class=del data-dw=${x.id}>削除</button></div></div></div>`},'wish',false)||'<p class=muted>登録はまだありません。</p>'}
 <h3>カードを検索して追加</h3><div id=wpk></div><form class=bar id=wf><input id=wq placeholder="カード名（空欄ならセット内の全カード）"><select id=wl><option value=auto>自動（日本語・英語どちらでも）</option><option value=en>英語版</option><option value=ja>日本語版</option><option value=any>すべて</option></select><button>検索</button></form><p id=ws class=muted></p><div id=wr class=grid></div><div id=wn></div>`;
 X.$('#wvm').value=wvm;X.$('#wvm').onchange=e=>{try{localStorage.setItem('wvm',e.target.value)}catch{}wish(X)};
 bindOpen('wish',X.app,false);let stop=false;X.$('#wsx').onclick=()=>{stop=true};
 X.$('#wsa').onclick=async()=>{const n=new Set(w.map(x=>pkey(x,'scryfall'))).size;if(!n)return alert('ほしい物が登録されていません。');
  if(!confirm(`ほしい物${n}種類のScryfall価格（USD）を取得します（${Math.ceil(n*0.15)}秒以上かかります）。24時間以内に取得済みのものはスキップします。よろしいですか？`))return;
  stop=false;X.$('#wsa').disabled=true;X.$('#wsx').hidden=false;
  try{const r=await bulkSfPrices(w,t=>X.$('#wss').textContent=t,()=>stop);alert(`完了: 取得 ${r.ok}件 / スキップ ${r.skip}件 / 価格なし ${r.none}件 / エラー ${r.err}件${stop?'（中止しました）':''}`);wish(X)}catch(e){X.$('#wss').textContent=e.message;X.$('#wsa').disabled=false}};
 const pk=await sp.mount(X.$('#wpk'));X.$('#wf').onsubmit=async e=>{e.preventDefault();X.$('#ws').textContent='検索中…';try{const qy=(X.$('#wq').value+(pk.code()?' set:'+pk.code():'')).trim();if(!qy)throw new Error('カード名を入力するか、セットを選択してください。');found=await X.sfSearch(qy,X.$('#wl').value);X.$('#ws').textContent=found.length+'件';
  X.$('#wr').innerHTML=found.map((c,i)=>`<a class=item data-i=${i}><img src="${X.esc(X.img(c))}" alt=""><span class=muted>${c.set.toUpperCase()} #${c.collector_number} ${X.LN(c.lang)}</span></a>`).join('')}catch(er){X.$('#ws').textContent=er.message}};
 X.$('#wr').onclick=e=>{const a=e.target.closest('[data-i]');if(!a)return;const c=found[a.dataset.i];
  X.$('#wn').innerHTML=`<form class=f id=nf><div class=wide><b>${X.esc(c.printed_name||c.name)}</b> ${c.set.toUpperCase()} #${c.collector_number}</div><label>希望言語<select name=l>${X.opts(X.LANG,c.lang)}</select></label><label>希望仕様<select name=f>${X.opts(Object.entries(X.FIN),c.finishes[0])}</select></label><label>希望状態<select name=c>${X.COND.map(k=>`<option>${k}</option>`).join('')}</select></label><label>購入希望枚数<input name=q type=number min=1 value=1 required></label><label>希望購入価格（円）<input name=t type=number min=0></label><label class=wide>備考<input name=n></label><div class=wide id=vpn></div><button class=wide>ほしい物に追加</button></form>`;
  const vp=versionPicker(X,X.$('#vpn'),{oracleId:c.oracle_id||c.card_faces?.[0]?.oracle_id,lang:c.lang,printingId:c.id});
  X.$('#nf').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.target);try{const c2=await printingIn(vp.get()||c,f.get('l'));if(!c2.finishes.includes(f.get('f')))throw new Error('この言語版には選択した仕様がありません。');await db.put('wishlist',{printingId:await X.savePrinting(c2),language:f.get('l'),finish:f.get('f'),condition:f.get('c'),qty:+f.get('q')||1,targetPrice:f.get('t')===''?null:+f.get('t'),note:f.get('n')});wish(X)}catch(er){alert(er.message)}}};
 X.app.onclick=async e=>{const d=e.target.dataset;if(d.ew)return editWish(X,d.ew);if(d.pr)return priceForm(X,d.pr);if(d.sp){e.target.disabled=true;try{await sfPrice(await db.get('wishlist',d.sp));wish(X)}catch(er){alert(er.message);e.target.disabled=false}return}if(d.dw&&confirm('ほしい物リストから削除します。よろしいですか？')){await db.remove('wishlist',d.dw);wish(X)}
  if(d.bt){const x=await db.get('wishlist',d.bt),q=parseInt(prompt('購入枚数',String(x.qty||1)));if(!(q>0))return;const u=prompt('購入単価（円）。不明なら空欄',x.targetPrice??'');
   const hs=await db.where('holdings','printingId',x.printingId);let hd=hs.find(y=>y.language===x.language&&y.finish===x.finish&&y.condition===x.condition&&!y.locationId&&!y.deckId);
   hd=await db.put('holdings',hd?{...hd,quantity:hd.quantity+q}:{printingId:x.printingId,language:x.language,finish:x.finish,condition:x.condition,quantity:q,locationId:null,note:x.note||''});
   await db.put('purchases',{holdingId:hd.id,date:new Date().toISOString().slice(0,10),qty:q,unitPrice:u?+u:null,totalAmount:u?+u*q:null,store:'',receiptId:null,note:'ほしい物リストから移行'});
   await db.remove('wishlist',x.id);location.hash='#/h/'+hd.id}}}

async function editWish(X,id){const x=await db.get('wishlist',id),p=await db.get('printings',x.printingId);X.$('#ewf')?.remove();const fm=document.createElement('form');fm.className='f';fm.id='ewf';
 fm.innerHTML=`<b class=wide>ほしい物を編集</b><label>希望言語<select name=l>${X.opts(X.LANG,x.language)}</select></label><label>希望仕様<select name=f>${X.opts(Object.entries(X.FIN),x.finish)}</select></label><label>希望状態<select name=c>${X.COND.map(k=>`<option${k===x.condition?' selected':''}>${k}</option>`).join('')}</select></label><label>購入希望枚数<input name=q type=number min=1 value=${x.qty||1} required></label><label>希望購入価格（円）<input name=t type=number min=0 value="${x.targetPrice??''}"></label><label class=wide>備考<input name=n value="${X.esc(x.note)}"></label><div class=wide id=vpw></div><button>変更を保存</button><button type=button class=sub id=ewc>キャンセル</button>`;
 X.$(`[data-ew="${id}"]`).closest('.item').after(fm);X.$('#ewc').onclick=()=>fm.remove();const pk=versionPicker(X,X.$('#vpw'),{oracleId:p.cardId,lang:x.language,printingId:x.printingId});
 fm.onsubmit=async e=>{e.preventDefault();const f=new FormData(fm);try{let pid=x.printingId;const ch=pk.get(),base=ch||(f.get('l')!==p.lang?{set:p.setCode,collector_number:p.collectorNumber,lang:p.lang}:null);if(base){const c2=await printingIn(base,f.get('l'));if(!c2.finishes.includes(f.get('f')))throw new Error('この版・言語には、選択した仕様がありません。');pid=await X.savePrinting(c2)}await db.put('wishlist',{...x,printingId:pid,language:f.get('l'),finish:f.get('f'),condition:f.get('c'),qty:+f.get('q')||1,targetPrice:f.get('t')===''?null:+f.get('t'),note:f.get('n')});wish(X)}catch(er){alert(er.message)}}}

function priceForm(X,id){X.$('#wpf')?.remove();const fm=document.createElement('form');fm.className='f';fm.id='wpf';
 fm.innerHTML=`<b class=wide>確認した価格を記録</b><label>価格の種類<select name=s><option value=hareruya>晴れる屋（円）</option><option value=tcgplayer>TCGplayer（USD）</option></select></label><label>価格<input name=p type=number min=0.01 step=0.01 required></label><p class=muted wide>晴れる屋は、この希望の言語・状態・仕様の価格として記録します。購入済みにして所有カードへ移すと、同じ条件の価格履歴が引き継がれます。TCGplayerは、印刷版・仕様ごとの記録です。</p><button class=wide>価格を記録</button><button type=button class=sub id=wpc>キャンセル</button>`;
 X.$(`[data-pr="${id}"]`).closest('.item').after(fm);X.$('#wpc').onclick=()=>fm.remove();
 fm.onsubmit=async e=>{e.preventDefault();const f=new FormData(fm),s=f.get('s');await addPrice(await db.get('wishlist',id),s,+f.get('p'),s==='hareruya'?'JPY':'USD');wish(X)}}
// 印刷バージョン（セット・番号・特殊仕様）の選択。同じカードの別の版をScryfallから一覧し、選んだ版を返す
export function versionPicker(X,box,cur){let chosen=null;
 box.innerHTML='<div class=row><button type=button class=sub data-vb>印刷バージョンを変更…</button><span class=muted data-vs>現在の版のまま</span></div><div class=grid data-vl></div>';
 const st=box.querySelector('[data-vs]'),gl=box.querySelector('[data-vl]');
 const T=c=>[c.border_color==='borderless'&&'ボーダーレス',c.full_art&&'フルアート',...(c.frame_effects||[]).map(f=>({showcase:'ショーケース',extendedart:'拡張アート',etched:'エッチング'})[f]||f),...(c.promo_types||[]).map(x=>'プロモ:'+x)].filter(Boolean).join('・');
 box.querySelector('[data-vb]').onclick=async()=>{const lang=box.closest('form')?.querySelector('[name=lang],[name=l]')?.value||cur.lang;st.textContent='検索中…';
  try{const r=await X.sfSearch('oracle_id:'+cur.oracleId,lang);st.textContent=r.length?`${r.length}件の版があります。選んでください`:'この言語の版が見つかりません';
   gl.innerHTML=r.map((c,i)=>`<a class=item data-v=${i}><img src="${X.esc(X.img(c))}" alt=""><span class=muted>${X.esc(c.set.toUpperCase())} #${X.esc(c.collector_number)}${c.id===cur.printingId?'（現在）':''}<br>${X.esc(T(c))}</span></a>`).join('');
   gl.onclick=e=>{const a=e.target.closest('[data-v]');if(!a)return;chosen=r[a.dataset.v];if(chosen.id===cur.printingId)chosen=null;
    st.textContent=chosen?`選択中: ${chosen.set.toUpperCase()} #${chosen.collector_number} ${T(chosen)}（保存で反映）`:'現在の版のまま';
    gl.querySelectorAll('.item').forEach(x=>x.style.outline='');a.style.outline='3px solid var(--ac)'}}catch(er){st.textContent=er.message}};
 return{get:()=>chosen}}
// デッキの不足カードを所有カードとして登録する（購入情報なし。版・購入履歴は登録後に詳細画面で編集できる）
function regPanel(X,id,rows,C,mode='own',host){const box=host||X.$('#rgp');
 if(!rows.length){box.innerHTML='<p class=muted>不足しているカードはありません。</p>';return}
 const sel=(n,o,v)=>`<select name=${n}>${X.opts(o,v)}</select>`,CD=X.COND.map(c=>[c,c]),FN=Object.entries(X.FIN);
 box.innerHTML=`<form class=f id=rgf><b class=wide>${mode==='wish'?'ほしい物リストに登録（希望価格などは登録後に編集できます）':'所有登録（購入情報は登録後にカード詳細で追加・編集できます）'}</b><label>言語（全行に適用）<select id=rgl>${X.opts(X.LANG,'en')}</select></label><label>状態（全行に適用）<select id=rgc>${X.opts(CD,'NM')}</select></label>
 <div class=wide><table><tr><th>登録<th>カード<th>版<th>言語<th>仕様<th>状態<th>枚数</tr>${rows.map((r,i)=>`<tr><td><input type=checkbox name=on${i} checked aria-label="登録する"><td>${X.esc(C.get(r.cardId)?.nameJa||C.get(r.cardId)?.nameEn||'')}<td>${r.setCode?X.esc(r.setCode.toUpperCase()+' #'+r.collectorNumber):'既定の版'}<td>${sel('l'+i,X.LANG,'en')}<td>${sel('f'+i,FN,'nonfoil')}<td>${sel('c'+i,CD,'NM')}<td><input name=q${i} type=number min=1 value=${r.qty} style="width:4.5rem"></tr>`).join('')}</table></div><button class=wide>${mode==='wish'?'チェックした行をほしい物に登録する':'チェックした行を所有登録する'}</button><button type=button class=sub id=rgx>閉じる</button></form>`;
 X.$('#rgx').onclick=()=>{box.innerHTML='';X.$('#rgrow')?.remove()};X.$('#rgl').onchange=e=>box.querySelectorAll('[name^=l]').forEach(s=>s.value=e.target.value);X.$('#rgc').onchange=e=>box.querySelectorAll('[name^=c]:not(#rgc)').forEach(s=>{if(s.tagName==='SELECT')s.value=e.target.value});
 X.$('#rgf').onsubmit=async ev=>{ev.preventDefault();const f=new FormData(ev.target),errs=[];let ok=0;ev.target.querySelector('button.wide').disabled=true;
  for(const[i,r]of rows.entries()){if(!f.get('on'+i))continue;const nm=C.get(r.cardId)?.nameEn||'';
   try{const lang=f.get('l'+i),fin=f.get('f'+i),cond=f.get('c'+i),q=+f.get('q'+i);if(!(q>=1))throw new Error('枚数が正しくありません');
    const c=r.sfId?await sf('https://api.scryfall.com/cards/'+r.sfId):await sf('https://api.scryfall.com/cards/named?exact='+encodeURIComponent(nm));if(!c)throw new Error('カード情報を取得できません');
    const c2=await printingIn(c,lang);if(!c2.finishes.includes(fin))throw new Error('この版・言語には、選択した仕様がありません');
    const pid=await X.savePrinting(c2);
    if(mode==='wish'){const w=(await db.all('wishlist')).find(x=>x.printingId===pid&&x.language===lang&&x.finish===fin&&x.condition===cond);await db.put('wishlist',w?{...w,qty:(w.qty||1)+q}:{printingId:pid,language:lang,finish:fin,condition:cond,qty:q,targetPrice:null,note:'デッキリストから登録'});ok++;continue}
    const hd=(await db.where('holdings','printingId',pid)).find(x=>x.language===lang&&x.finish===fin&&x.condition===cond&&!x.locationId&&!x.deckId);
    await db.put('holdings',hd?{...hd,quantity:hd.quantity+q}:{printingId:pid,language:lang,finish:fin,condition:cond,quantity:q,locationId:null,note:'デッキリストから登録'});ok++}
   catch(er){errs.push(nm+'：'+er.message)}}
  alert(`${ok}件を${mode==='wish'?'ほしい物リスト':'所有カード'}に登録しました。`+(errs.length?'\n\n登録できなかった行:\n'+errs.join('\n'):''));deck(X,id)}}
// 所有カードをデッキリストにも登録する（同じデッキ・区分に同じカードがあれば枚数を加算）
export async function addToDeck(deckId,cardId,board,qty){
 const e=(await db.where('deckEntries','deckId',deckId)).find(x=>x.cardId===cardId&&x.board===board);
 return db.put('deckEntries',e?{...e,qty:e.qty+qty}:{deckId,cardId,board,qty})}
const sameGrp=(x,h)=>x.language===h.language&&x.finish===h.finish&&(x.locationId||null)===(h.locationId||null)&&(x.deckId||null)===(h.deckId||null)&&(x.deckBoard||null)===(h.deckBoard||null);
// ---- 色別のグループ表示（白・青・黒・赤・緑・多色・無色・土地の順。グループ内は名前順）
const GL=['白','青','黒','赤','緑','多色','無色','土地'],CO='WUBRG';
function colorOf(c){const cs=(c.colors||[]).slice().sort((a,b)=>CO.indexOf(a)-CO.indexOf(b));
 if(cs.length>1)return{g:5,sub:cs.join('')};if(cs.length===1)return{g:CO.indexOf(cs[0]),sub:''};return{g:/Land/.test(c.typeLine||'')?7:6,sub:''}}
const OPEN={};
export function bindOpen(ctx,box,force){box.querySelectorAll('details.cg').forEach(d=>{const i=+d.className.match(/cg(\d)/)[1];d.ontoggle=()=>{if(force)return;const s=OPEN[ctx]||(OPEN[ctx]=new Set());d.open?s.add(i):s.delete(i)}})}
export function grouped(rows,card,qty,render,ctx,force){const gs=GL.map(()=>[]);for(const r of rows)gs[colorOf(card(r)).g].push(r);
 return gs.map((a,i)=>{if(!a.length)return'';a.sort((x,y)=>colorOf(card(x)).sub.localeCompare(colorOf(card(y)).sub)||(card(x).nameEn||'').localeCompare(card(y).nameEn||''));
  return`<details${force||OPEN[ctx]?.has(i)?' open':''} class="cg cg${i}"><summary>${GL[i]}<span class=muted>（${a.length}件・${a.reduce((t,r)=>t+(qty(r)||0),0)}枚）</span></summary>${a.map(render).join('')}</details>`}).join('')}

// デッキに画像が無いカードの画像をScryfallから補う（取得したURLはこの端末のデッキ行に保存）
async function fillImages(X,list,mine){for(const r of list){try{const c=await sf('https://api.scryfall.com/cards/'+r.sfId);if(!c)continue;
  const g=k=>c.image_uris?.[k]||c.card_faces?.[0]?.image_uris?.[k]||'',small=g('small'),nrm=g('normal');if(!small&&!nrm)continue;
  for(const e of mine.filter(x=>x.cardId===r.cardId))await db.putRaw('deckEntries',{...e,img:small,imgN:nrm});
  X.app.querySelectorAll(`[data-card="${r.cardId}"]`).forEach(el=>{if(el.tagName==='IMG')el.src=nrm||small;else{const im=document.createElement('img');im.src=nrm||small;im.alt=el.textContent;im.loading='lazy';im.dataset.card=r.cardId;el.replaceWith(im)}})}catch{}}}
