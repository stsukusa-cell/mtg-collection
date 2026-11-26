import * as db from './db.js';
import * as bk from './backup.js';
import * as up from './update.js';
import * as ex from './extra.js';
import * as sy from './sync.js';
import * as sp from './setpick.js';
import * as im from './import.js';
const COND=['NM','SP','MP','HP','Poor'];
const LANG=[['ja','日本語'],['en','英語'],['zhs','簡体字中国語'],['zht','繁体字中国語'],['ko','韓国語'],['de','ドイツ語'],['fr','フランス語'],['it','イタリア語'],['es','スペイン語'],['pt','ポルトガル語'],['ru','ロシア語']];
const FIN={nonfoil:'通常',foil:'Foil',etched:'エッチングFoil'};
const LN=k=>LANG.find(l=>l[0]===k)?.[1]||k;
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const yen=n=>'¥'+Number(n).toLocaleString('ja-JP');
const opts=(a,sel)=>a.map(([v,t])=>`<option value="${esc(v)}"${v===sel?' selected':''}>${esc(t)}</option>`).join('');
const tags=p=>[p.borderColor==='borderless'&&'ボーダーレス',p.fullArt&&'フルアート',...(p.frameEffects||[]).map(f=>({showcase:'ショーケース',extendedart:'拡張アート',etched:'エッチング'})[f]||f),...(p.promoTypes||[]).map(x=>'プロモ:'+x)].filter(Boolean).map(t=>`<span class=tag>${esc(t)}</span>`).join('');
const m=a=>new Map(a.map(x=>[x.id,x]));
async function load(){const[h,p,c,s,pu,l]=await Promise.all(['holdings','printings','cards','sets','purchases','locations'].map(x=>db.all(x)));return{h,P:m(p),C:m(c),S:m(s),pu,L:m(l)}}
const locSel=(L,sel,DK=[])=>`<option value="">未設定</option>`+[...L.values()].map(l=>`<option value="${l.id}"${l.id===sel?' selected':''}>${esc(l.name)}</option>`).join('')+DK.map(d=>`<option value="d:${d.id}"${'d:'+d.id===sel?' selected':''}>デッキ: ${esc(d.name)}</option>`).join('');

// ---- Scryfall（カード情報の取得のみ。所有データは送信しない）
async function sfSearch(q,lang){let s=q.trim();if(lang==='auto')lang=/[^\x00-\x7F]/.test(s)?'ja':'en';if(lang!=='any'&&!/lang:/.test(s))s+=' lang:'+lang;
 const r=await fetch('https://api.scryfall.com/cards/search?unique=prints&include_extras=true&order=released&q='+encodeURIComponent(s),{headers:{Accept:'application/json'}});
 if(r.status===404)return[];if(!r.ok)throw new Error('Scryfallから取得できませんでした（'+r.status+'）。時間をおいて再実行してください。');return(await r.json()).data}
const img=(c,k='small')=>c.image_uris?.[k]||c.card_faces?.[0]?.image_uris?.[k]||'';
async function savePrinting(c){
 const oid=c.oracle_id||c.card_faces?.[0]?.oracle_id,f=c.card_faces?.[0]||{};
 const old=await db.get('cards',oid),ja=c.lang==='ja'?(c.printed_name||null):null;
 if(!old||(!old.nameJa&&ja))await db.put('cards',{...old,id:oid,nameEn:c.name,nameJa:ja||old?.nameJa||null,typeLine:c.type_line||f.type_line,manaCost:c.mana_cost||f.mana_cost,colors:c.colors||f.colors,power:c.power||f.power,toughness:c.toughness||f.toughness,oracleText:c.oracle_text||f.oracle_text});
 if(!await db.get('sets',c.set_id))await db.put('sets',{id:c.set_id,code:c.set,name:c.set_name,setType:c.set_type});
 if(!await db.get('printings',c.id))await db.put('printings',{id:c.id,cardId:oid,setId:c.set_id,setCode:c.set,collectorNumber:c.collector_number,lang:c.lang,finishes:c.finishes,frameEffects:c.frame_effects||[],promoTypes:c.promo_types||[],borderColor:c.border_color,fullArt:c.full_art,artist:c.artist,rarity:c.rarity,releasedAt:c.released_at,imgSmall:img(c),imgNormal:img(c,'normal'),printedName:c.printed_name||null,tcgUri:c.purchase_uris?.tcgplayer||null});
 return c.id}

// ---- レシート（PDFはカードデータと別ストアにBlobで保存）
async function saveReceipt(file){if(!file||!file.size)return null;
 if(!/pdf/i.test(file.type)&&!/\.pdf$/i.test(file.name))throw new Error('レシートはPDFファイルのみ添付できます。');
 const buf=await file.arrayBuffer(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',buf))].map(b=>b.toString(16).padStart(2,'0')).join('');
 return(await db.put('receipts',{name:file.name,size:file.size,sha256:hash,blob:new Blob([buf],{type:'application/pdf'})})).id}
const purchaseFrom=async(hid,fd,rid)=>{const date=fd.get('date'),unit=fd.get('unit'),store=fd.get('store').trim(),file=fd.get('file'),q=+fd.get('qty')||1;
 if(!date&&unit===''&&!store&&!(file&&file.size))return null;
 return db.put('purchases',{holdingId:hid,date,qty:q,unitPrice:unit===''?null:+unit,totalAmount:unit===''?null:+unit*q,store,receiptId:rid||await saveReceipt(file),note:''})};

// ---- 一覧
async function viewList(){const{h,P,C,S,pu,L}=await load(),PH=await db.all('priceHistory'),DK=m(await db.all('decks')),FX=await up.fxEff(),HM=await up.hrMap();
 const sfl=x=>PH.filter(r=>r.key===up.pkey(x,'scryfall')).sort((a,b)=>a.at.localeCompare(b.at)).at(-1),jp=r=>r?(FX?yen(Math.round(r.price*FX.eff)):'$'+r.price.toFixed(2)):'';
 const pzs=x=>{const a=PH.filter(r=>r.key===up.pkey(x,'hareruya')).sort((a,b)=>a.at.localeCompare(b.at)).at(-1);return a?yen(a.price):'未記録'};
 const where=x=>x.deckId&&DK.get(x.deckId)?'デッキ: '+DK.get(x.deckId).name:(L.get(x.locationId)?.name||'');
 const tagT=p=>[p.borderColor==='borderless'&&'ボーダーレス',p.fullArt&&'フルアート',...(p.frameEffects||[]).map(f=>({showcase:'ショーケース',extendedart:'拡張アート',etched:'エッチング'})[f]||f),...(p.promoTypes||[]).map(x=>'プロモ:'+x)].filter(Boolean);
 const lk=g=>`<span class=lk><a href="${esc(up.wisdomUrl(g.c))}" target=_blank rel=noopener title="Wisdom Guild（カード情報）">WG</a><a href="${esc(up.hareruyaUrl(g.c,g.p,g.x,'ver',HM))}" target=_blank rel=noopener title="晴れる屋（この版のセット・Foil指定で検索）">晴</a></span>`;
 app.innerHTML=`<div class="bar fbar"><input id=q type=search placeholder="カード名・セット名・略号・保管場所・デッキ"><select id=fc><option value="">状態</option>${COND.map(c=>`<option>${c}</option>`).join('')}</select><select id=fl><option value="">言語</option>${opts(LANG)}</select><select id=ff><option value="">仕様</option>${opts(Object.entries(FIN))}</select><select id=vm aria-label="表示形式"><option value=c>コンパクト</option><option value=d>詳細（価格つき）</option><option value=t>テキストのみ（イラストなし）</option></select></div><p id=bk class=err></p><p id=sum class=muted></p><div class=row><button type=button class=sub id=sfa>Scryfall価格を一括取得</button><button type=button class=sub id=sfx hidden>中止</button><span id=sfs class=muted></span></div><div id=list></div>`;
 try{$('#vm').value=localStorage.getItem('vm')||'c'}catch{}
 const draw=()=>{const q=$('#q').value.toLowerCase(),fc=$('#fc').value,fl=$('#fl').value,ff=$('#ff').value,vm=$('#vm').value;try{localStorage.setItem('vm',vm)}catch{}
  const rows=h.map(x=>{const p=P.get(x.printingId),c=C.get(p?.cardId),ps=pu.filter(y=>y.holdingId===x.id);return{x,p,c,ps,tot:ps.some(y=>y.totalAmount!=null)?ps.reduce((a,y)=>a+(y.totalAmount||0),0):null}})
  .filter(r=>r.p&&r.c&&r.x.quantity>0&&(!fc||r.x.condition===fc)&&(!fl||r.x.language===fl)&&(!ff||r.x.finish===ff)&&(!q||[r.c.nameEn,r.c.nameJa,r.p.printedName,r.p.setCode,S.get(r.p.setId)?.name,where(r.x)].join(' ').toLowerCase().includes(q)))
  .sort((a,b)=>a.c.nameEn.localeCompare(b.c.nameEn));
  // 同じ版・言語・仕様・保管場所で状態だけが違うものは1行にまとめ、状態別の枚数を表示する
  const gm=new Map();for(const r of rows){const k=[r.x.printingId,r.x.language,r.x.finish,r.x.locationId||'',r.x.deckId||'',r.x.deckBoard||''].join('|'),cd={cond:r.x.condition,qty:r.x.quantity,id:r.x.id,x:r.x},g=gm.get(k);
   if(g){g.conds.push(cd);g.qtyAll+=r.x.quantity;if(r.tot!=null)g.tot=(g.tot||0)+r.tot}else gm.set(k,{...r,conds:[cd],qtyAll:r.x.quantity})}
  const gr=[...gm.values()];for(const g of gr){g.conds.sort((a,b)=>COND.indexOf(a.cond)-COND.indexOf(b.cond));g.pid=[...g.conds].sort((a,b)=>b.qty-a.qty)[0].id}
  const known=gr.filter(g=>g.tot!=null),force=!!(q||fc||fl||ff);
  $('#sum').textContent=`${gr.length}件 / ${gr.reduce((a,g)=>a+g.qtyAll,0)}枚 / 購入総額 ${yen(known.reduce((a,g)=>a+g.tot,0))}${known.length<gr.length?`（購入額の記録がない${gr.length-known.length}件は含まず）`:''}`;
  const nm=(c,p)=>c.nameJa||p.printedName||c.nameEn,ct=g=>g.conds.map(c=>g.conds.length>1?`${c.cond}×${c.qty}`:c.cond).join(' / ');
  $('#list').innerHTML=ex.grouped(gr,g=>g.c,g=>g.qtyAll,g=>{const{x,p,c,tot}=g;return vm==='d'
   ?`<div class=item data-go="#/h/${g.pid}" role=link tabindex=0><img src="${esc(p.imgSmall)}" alt="" loading=lazy><div><b>${esc(nm(c,p))}</b><span class=muted>${esc(c.nameEn)}</span> ${lk(g)}<br><span class=muted>${esc(p.setCode.toUpperCase())} #${esc(p.collectorNumber)} / ${LN(x.language)} / ${esc(ct(g))} / ${FIN[x.finish]}${where(x)?' / '+esc(where(x)):''}</span><br>${tags(p)}<span class=muted>${tot!=null?'購入 '+yen(tot):'購入額 未記録'}</span><br><span class=muted>晴れる屋 ${g.conds.map(c=>c.cond+' '+pzs(c.x)).join(' / ')}</span><br><span class=muted>${sfl(x)?'Scryfall '+jp(sfl(x))+(FX?'（$'+sfl(x).price.toFixed(2)+'）':''):'Scryfall価格 未記録'}</span></div><div class=qty>×${g.qtyAll}</div></div>`
   :vm==='t'?`<div class="item t" data-go="#/h/${g.pid}" role=link tabindex=0><span><b>${esc(nm(c,p))}</b> ${lk(g)}<span class=muted>${esc(p.setCode.toUpperCase())} #${esc(p.collectorNumber)}・${[LN(x.language),ct(g),x.finish!=='nonfoil'?FIN[x.finish]:'',...tagT(p),where(x)].filter(Boolean).map(esc).join('・')}</span></span><span class=qty>×${g.qtyAll}<small>${jp(sfl(x))||'—'}</small></span></div>`
   :`<div class="item c" data-go="#/h/${g.pid}" role=link tabindex=0><span class=art><img src="${esc(p.imgSmall)}" alt="${esc(nm(c,p))}のイラスト" loading=lazy></span><div><b>${esc(nm(c,p))}</b> <span class=muted>${esc(p.setCode.toUpperCase())} #${esc(p.collectorNumber)}</span> ${lk(g)}<br><span class=muted>${[LN(x.language),ct(g),x.finish!=='nonfoil'?FIN[x.finish]:'',...tagT(p),where(x)].filter(Boolean).map(esc).join('・')}</span></div><div class=qty>×${g.qtyAll}<small title="Scryfall参考価格（1枚・円換算）">${jp(sfl(x))||'—'}</small></div></div>`},'list',force)||'<p class=muted>該当するカードがありません。「カードを追加」から登録してください。</p>';
  ex.bindOpen('list',$('#list'),force)};
 app.querySelectorAll('input,select').forEach(e=>e.oninput=draw);draw();$('#list').onclick=e=>{if(e.target.closest('a'))return;const r=e.target.closest('[data-go]');if(r)location.hash=r.dataset.go};$('#list').onkeydown=e=>{if(e.key==='Enter'&&!e.target.closest('a')){const r=e.target.closest('[data-go]');if(r)location.hash=r.dataset.go}};let stop=false;$('#sfx').onclick=()=>{stop=true};
 $('#sfa').onclick=async()=>{const items=h.filter(x=>x.quantity>0),n=new Set(items.map(x=>up.pkey(x,'scryfall'))).size;
  if(!n||!confirm(`所有カード${n}種類のScryfall価格（USD）を取得します（${Math.ceil(n*0.15)}秒以上かかります）。24時間以内に取得済みのものはスキップします。よろしいですか？`))return;
  stop=false;$('#sfa').disabled=true;$('#sfx').hidden=false;
  try{const r=await up.bulkSfPrices(items,t=>$('#sfs').textContent=t,()=>stop);const msg=`完了: 取得 ${r.ok}件 / スキップ ${r.skip}件 / 価格なし ${r.none}件 / エラー ${r.err}件${stop?'（中止しました）':''}`;await viewList();$('#sfs').textContent=msg;return}catch(e){$('#sfs').textContent=e.message}
  $('#sfa').disabled=false;$('#sfx').hidden=true};
 const lb=await db.get('settings','lastBackup');if(!lb||Date.now()-new Date(lb.at)>7*864e5)$('#bk').innerHTML='7日以上バックアップしていません。<a href="#/settings">設定</a>から保存してください。'}


// ---- 追加
async function viewAdd(){const L=m(await db.all('locations')),DK=await db.all('decks');
 app.innerHTML=`<div id=spk></div><form class=bar id=sf><input id=sq placeholder="カード名（日本語・英語）。空欄ならセット内の全カード"><select id=sl><option value=auto>自動（日本語・英語どちらでも）</option><option value=en>英語版</option><option value=ja>日本語版</option><option value=any>すべての言語</option></select><button>検索</button></form><p id=st class=muted></p><div id=res class=grid></div><div id=form></div>`;
 let found=[];const pk=await sp.mount($('#spk'));
 $('#sf').onsubmit=async e=>{e.preventDefault();$('#st').textContent='検索中…';$('#res').innerHTML='';
  try{const qy=($('#sq').value+(pk.code()?' set:'+pk.code():'')).trim();if(!qy)throw new Error('カード名を入力するか、セットを選択してください。');found=await sfSearch(qy,$('#sl').value);$('#st').textContent=found.length?`${found.length}件の印刷版（セット略号・番号・仕様で選んでください）`:'見つかりませんでした。綴りや言語指定を変えてください。';
   $('#res').innerHTML=found.map((c,i)=>`<a class=item data-i=${i}><img src="${esc(img(c))}" alt="" loading=lazy><span class=muted>${esc(c.set.toUpperCase())} #${esc(c.collector_number)} ${LN(c.lang)}</span><span>${esc(c.printed_name||c.name)}</span></a>`).join('')}
  catch(err){$('#st').innerHTML=`<span class=err>${esc(err.message)}</span>`}};
 $('#res').onclick=e=>{const a=e.target.closest('[data-i]');if(!a)return;const c=found[a.dataset.i];
  $('#form').innerHTML=`<form class=f id=nf><div class=wide><b>${esc(c.printed_name||c.name)}</b> <span class=muted>${esc(c.set_name)}（${esc(c.set.toUpperCase())}）#${esc(c.collector_number)}</span></div>
  <label>言語<select name=lang>${opts(LANG,c.lang)}</select></label><label>仕様<select name=finish>${opts(Object.entries(FIN),c.finishes[0])}</select></label>
  <div class=wide><b>状態別の枚数</b><div class=row>${COND.map(k=>`<label>${k}<input name=q_${k} type=number min=0 value=${k==='NM'?1:0} style="width:5rem"></label>`).join('')}</div></div>
  <label>保管場所（デッキも選べます）<select name=loc>${locSel(L,'',DK)}</select></label><label>デッキ内の区分（保管場所がデッキのとき）<select name=board><option value=main>メイン</option><option value=side>サイド</option></select></label><label>購入日<input name=date type=date></label>
  <label>購入単価（円）<input name=unit type=number min=0 step=1></label><label>購入店舗<input name=store></label>
  <label class=wide>レシートPDF<input name=file type=file accept="application/pdf"></label><label class=wide>備考<textarea name=note></textarea></label><div class=wide id=vpa></div><button class=wide>所有カードに登録</button></form>`;
  const vp=ex.versionPicker(X,$('#vpa'),{oracleId:c.oracle_id||c.card_faces?.[0]?.oracle_id,lang:c.lang,printingId:c.id});
  $('#nf').onsubmit=async ev=>{ev.preventDefault();const fd=new FormData(ev.target),lv=fd.get('loc'),dI=lv.startsWith('d:')?lv.slice(2):null,lc=dI?'':lv;
   try{const c2=await up.printingIn(vp.get()||c,fd.get('lang')),lang=fd.get('lang'),fin=fd.get('finish');if(!c2.finishes.includes(fin))throw new Error('この言語版には選択した仕様がありません。');
    const qs=COND.map(k=>[k,Math.max(0,parseInt(fd.get('q_'+k))||0)]).filter(a=>a[1]>0);if(!qs.length)throw new Error('いずれかの状態の枚数を1以上にしてください。');
    const pid=await savePrinting(c2),hs=await db.where('holdings','printingId',pid);let first=null,rid;
    for(const[k,q]of qs){let hd=hs.find(x=>x.language===lang&&x.finish===fin&&x.condition===k&&(x.locationId||'')===lc&&(x.deckId||null)===dI);
     hd=await db.put('holdings',hd?{...hd,quantity:hd.quantity+q}:{printingId:pid,language:lang,finish:fin,condition:k,quantity:q,locationId:lc||null,deckId:dI,deckBoard:dI?fd.get('board'):null,note:fd.get('note')});
     first=first||hd;const f2=new FormData();for(const[a,b]of fd.entries())f2.append(a,b);f2.set('qty',q);const pr=await purchaseFrom(hd.id,f2,rid);if(pr?.receiptId)rid=pr.receiptId}
    location.hash='#/h/'+first.id}catch(err){alert(err.message)}};
  $('#nf').scrollIntoView()}}

// ---- 詳細
async function viewDetail(id){const hd=await db.get('holdings',id);if(!hd||hd.deletedAt){location.hash='#/';return}
 const p=await db.get('printings',hd.printingId),c=await db.get('cards',p.cardId),s=await db.get('sets',p.setId),pus=await db.where('purchases','holdingId',id),L=m(await db.all('locations')),DKs=await db.all('decks');
 const rc=m((await Promise.all(pus.filter(x=>x.receiptId).map(x=>db.get('receipts',x.receiptId)))).filter(Boolean));
 const pr=await db.where('priceHistory','printingId',hd.printingId),fx=(await up.fxEff())?.eff,HMd=await up.hrMap(),dtm=t=>new Date(t).toLocaleString('ja-JP');
 const fm=(v,c)=>c==='USD'?'$'+v.toFixed(2):yen(v),ser=k=>pr.filter(x=>x.key===up.pkey(hd,k)).sort((a,b)=>a.at.localeCompare(b.at));
 const blk=(a,c)=>{const l=a.at(-1),pv=a.at(-2);if(!l)return'<p class=muted>未記録</p>';const d=pv?l.price-pv.price:0;
  return`<p><b>${fm(l.price,c)}</b>${c==='USD'&&fx?` <span class=muted>（約${yen(Math.round(l.price*fx))}）</span>`:''}<br><span class=muted>取得 ${dtm(l.at)}${pv?` / 前回 ${fm(pv.price,c)}（${d>=0?'+':''}${fm(d,c)}、${pv.price?(d/pv.price*100).toFixed(1):'-'}%）`:' / 前回価格なし'}</span></p><details><summary class=muted>履歴 ${a.length}件</summary>${a.slice().reverse().slice(0,20).map(x=>`<div class=muted>${dtm(x.at)}　${fm(x.price,c)}</div>`).join('')}</details>`};
 const tcgLink=p.tcgUri||'https://www.tcgplayer.com/search/magic/product?q='+encodeURIComponent(c.nameEn);
 const tcgBlock=`<div><b>TCGplayer（USD・${FIN[hd.finish]}）</b><p class=muted>印刷版・仕様ごとの記録です。言語・状態は区別しません。記録する価格の種類（例: Market Price）は統一してください。</p>${blk(ser('tcgplayer'),'USD')}<form class=row id=tcf><input name=p type=number min=0.01 step=0.01 required placeholder="確認した価格（USD）" aria-label="TCGplayer価格"><button>価格を記録</button></form><a href="${esc(tcgLink)}" target=_blank rel=noopener>TCGplayerで開く（新しいタブ）</a></div>`;
 const priceHtml=`<h3>価格</h3><p class=muted>いずれも販売価格・参考価格です。買取価格や実際に売れる金額ではありません。</p><div class=detail><div><b>晴れる屋（${LN(hd.language)}・${hd.condition}・${FIN[hd.finish]}）</b>${blk(ser('hareruya'),'JPY')}
 <form class=row id=hp><input name=p type=number min=1 step=1 required placeholder="確認した販売価格（円）"><button>価格を記録</button></form><a href="${esc(up.hareruyaUrl(c,p,hd,'ver',HMd))}" target=_blank rel=noopener>晴れる屋で検索（この版）</a> ・ <a href="${esc(up.hareruyaUrl(c,p,hd,'num',HMd))}" target=_blank rel=noopener>（番号つき）</a> ・ <a href="${esc(up.hareruyaUrl(c,p,hd,'name'))}" target=_blank rel=noopener>（名前のみ）</a> ・ <a href="${esc(up.wisdomUrl(c))}" target=_blank rel=noopener>Wisdom Guild</a><br><button type=button class=sub id=hrb>晴れる屋のセットを指定</button> <span class=muted>${HMd[p.setCode.toLowerCase()]?'セットID '+HMd[p.setCode.toLowerCase()]+' で絞り込み中':'未指定（名前とFoil/通常のみで検索）'}</span></div>
 <div><b>Scryfall参考価格（USD・${FIN[hd.finish]}）</b><p class=muted>言語・状態は区別されません</p>${blk(ser('scryfall'),'USD')}<button class=sub id=sb>最新を取得</button> <span class=err id=se></span></div>${tcgBlock}</div>`;
 app.innerHTML=`<div class=card-head><img src="${esc(p.imgNormal)}" alt=""><div><h2>${esc(c.nameJa||p.printedName||c.nameEn)}</h2>${(c.nameJa||p.printedName)?`<p class=sub>${esc(c.nameEn)}</p>`:''}<dl class=meta><dt>セット<dd>${esc(s?.name)}（${esc(p.setCode.toUpperCase())}）<dt>番号<dd>#${esc(p.collectorNumber)}<dt>タイプ<dd>${esc(c.typeLine)} ${esc(c.manaCost||'')}<dt>イラスト<dd>${esc(p.artist||'-')}</dl><p>${tags(p)}</p><p class=muted style="font-size:.75rem">画像：Wizards of the Coast（Scryfall経由）</p></div></div>
 <h3>所有の登録内容</h3><form class=f id=hf><label>状態<select name=cond>${COND.map(x=>`<option${x===hd.condition?' selected':''}>${x}</option>`).join('')}</select></label><label>言語<select name=lang>${opts(LANG,hd.language)}</select></label><label>仕様<select name=finish>${opts(Object.entries(FIN),hd.finish)}</select></label><label>所有枚数<input name=qty type=number min=0 value=${hd.quantity}></label><label>保管場所（デッキも選べます）<select name=loc>${locSel(L,hd.deckId?'d:'+hd.deckId:hd.locationId,DKs)}</select></label><label>デッキ内の区分（保管場所がデッキのとき）<select name=board><option value=main${hd.deckBoard==='side'?'':' selected'}>メイン</option><option value=side${hd.deckBoard==='side'?' selected':''}>サイド</option></select></label><label class=wide>備考<textarea name=note>${esc(hd.note)}</textarea></label><div class=wide id=vp></div><button>変更を保存</button><button type=button class=del id=dh>この所有カードを削除</button></form>
 <h3>購入履歴</h3>${pus.length?`<table><tr><th>購入日<th>枚数<th>単価<th>合計<th>店舗<th>レシート<th></tr>${pus.sort((a,b)=>(b.date||'').localeCompare(a.date||'')).map(x=>`<tr><td>${esc(x.date||'-')}<td>${x.qty}<td>${x.unitPrice!=null?yen(x.unitPrice):'-'}<td>${x.totalAmount!=null?yen(x.totalAmount):'-'}<td>${esc(x.store||'-')}<td>${rc.get(x.receiptId)&&!rc.get(x.receiptId).deletedAt?`<a href=# data-v=${x.receiptId}>${esc(rc.get(x.receiptId).name)}</a> <button class="sub" data-dr=${x.receiptId}>削除</button>`:'-'}<td><button class=sub data-ep=${x.id}>編集</button> <button class=del data-dp=${x.id}>購入記録を削除</button></tr>`).join('')}</table>`:'<p class=muted>購入履歴はまだありません。</p>'}
${priceHtml}
 ${await ex.extraHtml(X,hd)}
 <form class=f id=pf><b class=wide>購入を追加</b><label>購入日<input name=date type=date></label><label>枚数<input name=qty type=number min=1 value=1></label><label>単価（円）<input name=unit type=number min=0></label><label>店舗<input name=store></label><label class=wide>レシートPDF<input name=file type=file accept="application/pdf"></label><label class=wide><span><input type=checkbox name=add checked> 所有枚数に加算する</span></label><button class=wide>購入を追加</button></form>`;
 ex.saleBind(X,hd,viewDetail);
 $('#hrb').onclick=async()=>{const t=prompt('晴れる屋の検索画面で、このセットを選んで検索した結果のURL（アドレス欄）を貼り付けてください。URLの「cardset=数字」を読み取って登録します。登録を解除するときは、空欄にしてください。');if(t===null)return;const n=t.trim()?up.parseHrId(t):null;if(t.trim()&&!n)return alert('URLから「cardset=数字」を読み取れませんでした。');await up.hrSave(p.setCode,n);viewDetail(id)};
 $('#tcf').onsubmit=async e=>{e.preventDefault();await up.addPrice(hd,'tcgplayer',+new FormData(e.target).get('p'),'USD');viewDetail(id)};
 $('#hp').onsubmit=async e=>{e.preventDefault();await up.addPrice(hd,'hareruya',+new FormData(e.target).get('p'),'JPY');viewDetail(id)};
 $('#sb').onclick=async()=>{$('#sb').disabled=true;try{await up.sfPrice(hd);viewDetail(id)}catch(e){$('#se').textContent=e.message;$('#sb').disabled=false}};
 const pk=ex.versionPicker(X,$('#vp'),{oracleId:c.id,lang:hd.language,printingId:hd.printingId});
 $('#hf').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),lang=f.get('lang'),fin=f.get('finish'),lv=f.get('loc'),dId=lv&&lv.startsWith('d:')?lv.slice(2):null,loc=dId?null:(lv||null);
  try{let pid=hd.printingId;const ch=pk.get(),base=ch||(lang!==hd.language?{set:p.setCode,collector_number:p.collectorNumber,lang:p.lang}:null);
   if(base){const c2=await up.printingIn(base,lang);if(!c2.finishes.includes(fin))throw new Error('この版・言語には、選択した仕様がありません。');pid=await savePrinting(c2)}
   {const dup=(await db.where('holdings','printingId',pid)).find(x=>x.id!==hd.id&&x.language===lang&&x.finish===fin&&x.condition===f.get('cond')&&(x.locationId||null)===loc&&(x.deckId||null)===dId);
    if(dup)throw new Error('変更先に、同じ版・言語・仕様・状態・保管場所の所有カードがすでにあります。「状態別の所有枚数」で枚数を調整してください。')}
   await db.put('holdings',{...hd,printingId:pid,condition:f.get('cond'),language:lang,finish:fin,quantity:+f.get('qty'),locationId:loc,deckId:dId,deckBoard:dId?f.get('board'):null,note:f.get('note')});viewDetail(id)}catch(err){alert(err.message)}};
 $('#dh').onclick=async()=>{if(confirm('この所有カードを削除します（購入履歴は削除印を付けて保持されます）。よろしいですか？')){await db.remove('holdings',id);location.hash='#/'}};
 $('#pf').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);try{if(!await purchaseFrom(id,f))return alert('購入日・単価・店舗・PDFのいずれかを入力してください。');
  if(f.get('add'))await db.put('holdings',{...hd,quantity:hd.quantity+(+f.get('qty')||1)});viewDetail(id)}catch(err){alert(err.message)}};
 app.onclick=async e=>{const t=e.target,g=k=>t.dataset[k];
  if(g('ep'))return editPurchase(g('ep'),id);
  if(g('v')){e.preventDefault();const r=await db.get('receipts',g('v'));if(r?.blob)open(URL.createObjectURL(r.blob))}
  if(g('dr')&&confirm('レシートPDFを削除します。元に戻せません。よろしいですか？')){const r=await db.get('receipts',g('dr'));await db.put('receipts',{...r,blob:null,deletedAt:new Date().toISOString()});viewDetail(id)}
  if(g('dp')&&confirm('この購入記録を削除します（所有枚数は変わりません）。よろしいですか？')){await db.remove('purchases',g('dp'));viewDetail(id)}}}

async function editPurchase(pid,hid){const x=await db.get('purchases',pid);$('#ef2')?.remove();const b=document.createElement('form');b.className='f';b.id='ef2';
 b.innerHTML=`<b class=wide>購入記録を編集</b><label>購入日<input name=date type=date value="${esc(x.date)}"></label><label>枚数<input name=qty type=number min=1 value=${x.qty}></label><label>単価（円）<input name=unit type=number min=0 value="${x.unitPrice??''}"></label><label>店舗<input name=store value="${esc(x.store)}"></label><label class=wide>レシートPDFを差し替え（空欄なら現状のまま）<input name=file type=file accept="application/pdf"></label><label class=wide>備考<input name=note value="${esc(x.note)}"></label><label class=wide><span><input type=checkbox name=sync> 枚数の変更を所有枚数にも反映する</span></label><button>変更を保存</button><button type=button class=sub id=ec>キャンセル</button>`;
 $('#pf').before(b);b.scrollIntoView();$('#ec').onclick=()=>b.remove();
 b.onsubmit=async e=>{e.preventDefault();const f=new FormData(b),q=+f.get('qty')||1,u=f.get('unit');
  try{const rid=await saveReceipt(f.get('file'));await db.put('purchases',{...x,date:f.get('date'),qty:q,unitPrice:u===''?null:+u,totalAmount:u===''?null:+u*q,store:f.get('store').trim(),note:f.get('note'),receiptId:rid||x.receiptId});
   if(f.get('sync')&&q!==x.qty){const hd=await db.get('holdings',hid);await db.put('holdings',{...hd,quantity:Math.max(0,hd.quantity+q-x.qty)})}viewDetail(hid)}catch(err){alert(err.message)}}}
// ---- 設定
async function viewSettings(){const L=await db.all('locations'),n=await Promise.all(['holdings','purchases','printings','receipts'].map(async x=>(await db.all(x)).length));
 const lb=await db.get('settings','lastBackup'),hrs=(await db.get('settings','hrsets'))?.map||{},fxs=await db.get('settings','fx'),fx=fxs?.rate,fee=fxs?.fee??0.38,ul=(await db.all('updateLog')).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,5),per=navigator.storage?.persisted?await navigator.storage.persisted():false;
 app.innerHTML=`<h2>保管場所</h2>${L.map(l=>`<div class=row><span>${esc(l.name)}</span><button class=sub data-rl=${l.id}>名称変更</button><button class=del data-dl=${l.id}>削除</button></div>`).join('')||'<p class=muted>未登録です。</p>'}<form class=row id=lf><input name=n placeholder="例: ストレージA" required><button>追加</button></form>
 <h2>データ状況</h2><dl class=meta><dt>所有カード<dd>${n[0]}件<dt>購入履歴<dd>${n[1]}件<dt>印刷版<dd>${n[2]}件<dt>レシートPDF<dd>${n[3]}件<dt>保存の永続化<dd>${per?'有効':'未確認'}<dt>端末ID<dd>${db.deviceId()}</dl><p class=muted>ブラウザのデータは、端末の都合で消えることがあります。下の「バックアップ」で、定期的にZIPを保存してください。</p>
 <p class=muted>状態の選択肢: ${COND.join(' / ')}。</p>
 <h2>Googleドライブ同期</h2><div id=sy></div>
 <h2>晴れる屋のセットID（利用者が登録したもの）</h2><p class=muted>カード詳細の「晴れる屋のセットを指定」で登録します。登録したセットは、晴れる屋のリンクがそのセットに絞り込まれます。</p>${Object.entries(hrs).map(([k,v])=>`<div class=row><span>${esc(k.toUpperCase())} → ${v}</span><button class=del data-hd=${k}>削除</button></div>`).join('')||'<p class=muted>登録はありません。</p>'}
 <h2>カード・セット情報の更新</h2><p class=muted>Scryfallの最新情報と比較します。所有カード・購入履歴は変更しません。登録済みの印刷版1件につき約0.1秒かかります。</p><div class=row><button id=ub>更新を確認</button></div><div id=up></div>
 ${ul.length?'<p class=muted>更新履歴: '+ul.map(x=>`${new Date(x.at).toLocaleString('ja-JP')}（新規セット${x.newSets}・印刷版${x.chPr}・日本語名${x.names}${x.errors.length?'・エラー'+x.errors.length:''}）`).join(' / ')+'</p>':''}
 <h2>為替レート（USD→円）</h2><form class=row id=fxf><input name=r type=number step=0.01 min=1 value="${fx||''}" placeholder="例: 150" required aria-label="ドル円レート"><label>手数料（%）<input name=fee type=number step=0.01 min=0 value="${fee}" style="width:6rem"></label><button>保存</button></form><p class=muted>円換算の実効レート = 設定レート × (1 + 手数料)${fx?'：現在 '+(fx*(1+fee/100)).toFixed(3)+' 円/ドル':''}</p>
 <h2>バックアップと端末間の移行</h2><p class=muted>最終バックアップ: ${lb?new Date(lb.at).toLocaleString('ja-JP'):'未実施'}。ZIPにはカード・購入履歴・レシートPDFがすべて含まれます。</p>
 <div class=row><button id=bd>バックアップをダウンロード</button>${window.showDirectoryPicker?'<button id=bf>フォルダに保存（直近5世代を保持）</button>':''}</div>
 <div class=row><label>復元（現在のデータを全置換）<input type=file id=rs accept=".zip"></label></div><div class=row><label>他の端末のバックアップを取り込み（統合）<input type=file id=mg accept=".zip"></label></div>
 <h2>CSV出力</h2><div class=row><button class=sub id=c1>所有カード一覧</button><button class=sub id=c2>購入履歴</button></div>
 <h2>データの初期化（テスト用）</h2><p class=err>この端末のすべての所有カード・購入履歴・レシートPDF・価格履歴・売却履歴・デッキ・ほしい物・保管場所を削除します。<b>元に戻せません。</b>実行前に、バックアップZIPを自動でダウンロードします。Googleドライブに同期済みのデータは削除されず、次の同期で戻ります（完全に消す場合は、ドライブの「MTG所有カード帳」フォルダも手動で削除してください）。</p>
 <form class=row id=rf><input name=t placeholder="確認のため「初期化」と入力" autocomplete=off aria-label="確認入力"><label><input type=checkbox name=r> カード・セット情報も削除する（セット一覧は再取得が必要）</label><button class=del id=rb disabled>すべて削除する</button></form>`;
 sy.mount(X,$('#sy'));
 $('#fxf').onsubmit=async e=>{e.preventDefault();{const f=new FormData(e.target);await db.put('settings',{id:'fx',rate:+f.get('r'),fee:f.get('fee')===''?0.38:+f.get('fee')})};viewSettings()};
 $('#ub').onclick=async()=>{const box=$('#up');$('#ub').disabled=true;
  try{const o=await up.check(t=>box.textContent=t);
   box.innerHTML=`<p>新規セット ${o.newSets.length}件 / セット変更 ${o.chSets.length}件 / 印刷版の更新 ${o.chPr.length}件 / カード情報の更新 ${o.chCards.length}件 / 日本語名の追加 ${o.names.length}件 / エラー ${o.err.length}件</p><ul>${o.lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>${o.err.slice(0,5).map(l=>`<p class=err>${esc(l)}</p>`).join('')}<div class=row><button id=ap>この内容で更新する</button></div>`;
   $('#ap').onclick=async()=>{$('#ap').disabled=true;try{await up.apply(o);alert('更新しました。');viewSettings()}catch(e){alert(e.message)}}}
  catch(e){box.innerHTML=`<p class=err>${esc(e.message)}</p>`}$('#ub').disabled=false};
 $('#rf').oninput=()=>{$('#rb').disabled=$('#rf').t.value.trim()!=='初期化'};
 $('#rf').onsubmit=async e=>{e.preventDefault();if($('#rf').t.value.trim()!=='初期化')return;if(!confirm('本当にすべて削除しますか？この操作は元に戻せません。'))return;
  try{await bk.backup('download');await db.resetAll($('#rf').r.checked);alert('初期化しました。');location.hash='#/';route();refreshUndo()}catch(er){alert(er.message)}};
 const run=async f=>{try{await f();viewSettings()}catch(e){alert(e.message)}};
 const dt=p=>new Date(p.man.createdAt).toLocaleString('ja-JP');
 $('#bd').onclick=()=>run(async()=>alert('保存しました: '+await bk.backup('download')));
 if($('#bf'))$('#bf').onclick=()=>run(async()=>alert('保存しました: '+await bk.backup('folder')));
 $('#c1').onclick=()=>bk.exportCsv('holdings');$('#c2').onclick=()=>bk.exportCsv('purchases');
 $('#rs').onchange=e=>run(async()=>{const f=e.target.files[0];if(!f)return;const p=await bk.read(f);
  if(!confirm(`整合性を確認しました。${dt(p)}のバックアップ（所有${p.man.counts.holdings}件・購入${p.man.counts.purchases}件・レシート${p.man.counts.receipts}件）で現在のデータを完全に置き換えます。実行前に現在のデータを自動でダウンロードして退避します。よろしいですか？`))return;
  await bk.backup('download');await bk.restore(p);alert('復元しました。')});
 $('#mg').onchange=e=>run(async()=>{const f=e.target.files[0];if(!f)return;const p=await bk.read(f);
  if(!confirm(`${dt(p)}のバックアップを現在のデータに統合します（同じカードは更新日時が新しい方を採用）。実行前に現在のデータを自動でダウンロードして退避します。よろしいですか？`))return;
  await bk.backup('download');const r=await bk.merge(p);alert(`追加 ${r.add}件 / 更新 ${r.upd}件 / 変更なし ${r.keep}件`)});
 $('#lf').onsubmit=async e=>{e.preventDefault();await db.put('locations',{name:new FormData(e.target).get('n').trim()});viewSettings()};
 app.onclick=async e=>{const hd=e.target.dataset.hd;if(hd){await up.hrSave(hd,null);viewSettings();return}const rl=e.target.dataset.rl;if(rl){const n=prompt('新しい名称');if(n?.trim()){await db.put('locations',{...await db.get('locations',rl),name:n.trim()});viewSettings()}}const i=e.target.dataset.dl;if(i&&confirm('この保管場所を削除します。よろしいですか？')){await db.remove('locations',i);viewSettings()}}}

async function route(){const[,v,id]=location.hash.split('/');
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')==='#/'+(v||'')));document.querySelector('nav a.on')?.scrollIntoView({inline:'center',block:'nearest'});app.onclick=null;
 try{await({add:viewAdd,h:viewDetail,settings:viewSettings,val:()=>ex.val(X),deck:i=>ex.deck(X,i),wish:()=>ex.wish(X),import:()=>im.view(X)}[v]||viewList)(id)}catch(e){app.innerHTML=`<p class=err>${esc(e.message)}</p>`}}
const X={$,app,esc,yen,opts,LANG,LN,COND,FIN,load,sfSearch,savePrinting,img};
const undoBtn=$('#undo');
async function refreshUndo(){const p=await db.undoPlan();undoBtn.disabled=!p;undoBtn.innerHTML=p?`<span>↩</span><span class=ut> 元に戻す：${esc(p.label)}</span>`:'<span>↩</span><span class=ut> 元に戻す</span>';undoBtn.title=p?'元に戻す：'+p.label:'元に戻す';undoBtn.setAttribute('aria-label',undoBtn.title)}
for(const t of['click','submit','change'])document.addEventListener(t,e=>{const el=e.target.closest?.('button,form,a,select,input');if(t==='click'&&el?.tagName==='INPUT')return;
 db.newOp(((e.submitter||el)?.textContent||el?.getAttribute?.('aria-label')||'操作').trim().slice(0,24));setTimeout(refreshUndo,900)},true);
undoBtn.onclick=async()=>{const p=await db.undoPlan();if(!p)return;const sl=await db.get('settings','syncLast');
 if(!confirm(`「${p.label}」で変更した${p.rows.length}件のデータを元に戻します（やり直しはできません）。${sl&&sl.at>p.at?'\n\nこの操作はGoogleドライブ同期の前に行ったものです。取り消した内容は次回の同期で他の端末に伝わります。':''}`))return;
 try{await db.undoApply(p);await route();await refreshUndo()}catch(e){alert(e.message)}};
addEventListener('hashchange',()=>{route();refreshUndo()});navigator.storage?.persist?.();refreshUndo();if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');route();
