// セット検索：名称の一部・略号・発売年・シリーズ名・種別で絞り込み、候補から選択する
import * as db from './db.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const TY={core:'基本セット',expansion:'拡張セット',masters:'マスターズ',commander:'統率者',draft_innovation:'ドラフト用',promo:'プロモ',token:'トークン',starter:'スターター',box:'ボックス',memorabilia:'記念品',funny:'ジョーク',masterpiece:'マスターピース',alchemy:'Alchemy',spellbook:'スペルブック',minigame:'ミニゲーム'};
export async function mount(box){
 const sets=(await db.all('sets')).sort((a,b)=>(b.releasedAt||'').localeCompare(a.releasedAt||'')),few=sets.length<50;let sel=null;
 box.innerHTML=`<div class=bar><input id=spq type=search autocomplete=off placeholder="セット名・略号・発売年・シリーズで検索（例: neo / innistrad / 2022）" aria-label="セット検索"><span id=spc></span></div><div id=sps></div>${few?'<p class=muted>セット一覧が少ないため、一部のセットしか候補に出ません。設定画面の「カード・セット情報の更新」を一度実行してください。セット名は英語の正式名称で検索します。</p>':''}`;
 const q=box.querySelector('#spq'),list=box.querySelector('#sps'),chip=box.querySelector('#spc');
 const hay=s=>`${s.name} ${s.code} ${s.releasedAt||''} ${s.block||''} ${TY[s.setType]||s.setType||''}`.toLowerCase();
 const pick=s=>{sel=s;q.value='';list.innerHTML='';chip.innerHTML=`<b>選択中: ${esc(s.name)}（${esc(s.code.toUpperCase())}）</b> <button type=button class=sub id=spx>解除</button>`;box.querySelector('#spx').onclick=()=>{sel=null;chip.innerHTML=''}};
 const draw=()=>{const t=q.value.toLowerCase().split(/\s+/).filter(Boolean);if(!t.length){list.innerHTML='';return}
  const r=sets.filter(s=>t.every(w=>hay(s).includes(w))).sort((a,b)=>(b.code===t[0])-(a.code===t[0])).slice(0,8);
  list.innerHTML=r.map((s,i)=>`<button type=button class=sub data-i=${i} style="display:block;width:100%;text-align:left;margin-bottom:.25rem">${esc(s.name)}（${esc(s.code.toUpperCase())}）<span class=muted> ${esc((s.releasedAt||'').slice(0,4))} ${esc(TY[s.setType]||s.setType||'')}</span></button>`).join('')||'<p class=muted>該当するセットがありません。</p>';
  list.onclick=e=>{const b=e.target.closest('[data-i]');if(b)pick(r[b.dataset.i])};q.onkeydown=e=>{if(e.key==='Enter'&&r[0]){e.preventDefault();pick(r[0])}}};
 q.oninput=draw;return{code:()=>sel?.code}}
