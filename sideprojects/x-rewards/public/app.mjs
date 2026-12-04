import {verifiedRateLabel} from './public-proof.mjs';
import { dollarsPerThousand,rangeFor,estimate,joinPayoutProofs,benchmarkObservations,formatCalculatorInput } from './metrics.mjs';
const $=(id)=>document.getElementById(id);
const integer=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const fmtDate=(s)=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'));
const rate=(n)=>n<0.01?'$'+n.toFixed(4):dollars.format(n);
function tag(name,text,style){
  const e=document.createElement(name);
  if(text!==undefined)e.textContent=String(text);
  if(style)e.className=style;
  return e;
}
function link(text,url){
  const a=tag('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function creatorLink(handle){
  if(!/^[a-z0-9_]{1,15}$/i.test(handle)||/^(?:unknown|redacted|anonymous|removed|deleted)$/i.test(handle))return tag('span',handle||'Unknown');
  const profile=link('@'+handle,'https://x.com/'+handle);profile.className='creator-profile';return profile;
}
const periods={rolling14:'Prior 14 days, exact dates unstated',reported_cycle:'Creator-reported; exact window not verified',approximate:'Approximate; exact dates unstated'};
const labels={verified:'Verified',total:'Total',premium:'Premium (creator wording)'};
function compareRows(data,strict){
  const frag=document.createDocumentFragment();
  const map=new Map();
  const joined=new Map((data.proofs?.rows||[]).map(r=>[r.creator.toLowerCase()+':'+r.cycle,r]));
  const payouts=new Map(data.payouts.map(r=>[r.creator_handle.toLowerCase()+':'+r.payout_cycle,r]));
  const benchmarkKeys=new Set(data.benchmark.map(o=>o.creator.toLowerCase()+':'+o.cycle+':'+o.metric));
  for(const row of data.observations.filter(o=>benchmarkKeys.has(o.creator.toLowerCase()+':'+o.cycle+':'+o.metric)===strict)){
    const k=row.creator.toLowerCase()+':'+row.cycle;
    if(!map.has(k))map.set(k,{...row,views:{},links:{}});
    const r=map.get(k);
    r.views[row.metric]=row;
    r.links[row.metric]=row.source;
  }
  if(!strict){
    for(const h of data.historical) map.set(h.creator+':earlier',{...h,views:{[h.metric]:h},links:{[h.metric]:h.source}});
    const denche=data.payouts.find(x=>x.creator_handle.toLowerCase()==='denche2005'&&x.payout_cycle==='2026-11-20');
    if(denche&&!map.has('denche2005:2026-11-20'))map.set('denche:second',{creator:denche.creator_handle,cycle:denche.payout_cycle,payoutUsd:Number(denche.payout_usd),kind:'no_count',views:{},links:{none:denche.source_post_url}});
  }
  for(const d of [...map.values()].sort((a,b)=>(b.cycle??'').localeCompare(a.cycle??'')||a.creator.localeCompare(b.creator))){
    const tr=tag('tr'), who=tag('th');who.scope='row';
    const reviewed=joined.get(d.creator.toLowerCase()+':'+d.cycle);
    who.append(creatorLink(d.creator));
    if(strict&&reviewed){const verified=tag('span',' ✓ Verified');verified.title='Payout and verified impressions screenshots match this cycle';who.append(verified);}
    who.append(tag('span',d.cycle?fmtDate(d.cycle)+' payout':d.label,'sub'));
    const duration=d.kind==='exact'?fmtDate(d.start)+' – '+fmtDate(d.end):periods[d.kind]??(d.kind==='historical'?'Creator retrospective':'No matching analytics disclosed');
    const amount=tag('td',undefined,'numeric');
    const archived=payouts.get(d.creator.toLowerCase()+':'+d.cycle);
    const payoutSource=reviewed?.payoutProof||archived?.receipt_media_url||(d.kind==='no_count'?d.links.none:null);
    amount.append(payoutSource?link(dollars.format(d.payoutUsd),payoutSource):tag('span',dollars.format(d.payoutUsd)));
    tr.append(who,tag('td',duration,'window'),amount);
    for(const metric of ['verified','total',...(strict?[]:['premium'])]){
      const x=d.views[metric], td=tag('td',undefined,'numeric');
      if(x)td.append(link((x.kind==='approximate'?'~':'')+integer.format(x.count),strict&&reviewed&&metric==='verified'?reviewed.impressionsProof:x.source),tag('span',rate(dollarsPerThousand(x))+' / 1K','sub'));
      else td.append(tag('span','—','missing'));
      tr.append(td);
    }
    frag.append(tr);
  }
  return frag;
}
function paintPayouts(data){
  const q=$('payout-search'), by=$('payout-cycle'), sort=$('payout-sort'), verified=$('payout-verified');
  const out=$('payout-status'), tbody=$('payout-rows'), chart=$('payout-chart'), wrap=$('payout-wrap');
  const prev=$('payout-prev'), next=$('payout-next');
  const btnChart=$('view-chart'), btnTable=$('view-table');
  const ledger=joinPayoutProofs(data.payouts,data.proofs?.rows||[]);
  const obsByKey=new Map();
  for(const o of data.observations||[]){
    const k=o.creator.toLowerCase()+':'+o.cycle;
    if(!obsByKey.has(k)||o.metric==='verified')obsByKey.set(k,o);
  }
  const verifiedMax=data.verifiedRange?.max??1;
  let page=0;
  let view='chart';
  const cycles=[...new Set(ledger.map(r=>r.payout_cycle))].sort().reverse();
  for(const cycle of cycles){const op=tag('option',fmtDate(cycle));op.value=cycle;by.append(op);}
  const parameters=new URLSearchParams(location.search);
  if(cycles.includes(parameters.get('cycle')))by.value=parameters.get('cycle');
  if(parameters.get('verified')==='1')verified.checked=true;
  if(parameters.get('view')==='table')view='table';
  if(data.proofs?.lastReviewedOn)$('review-status').textContent='Last reviewed '+fmtDate(data.proofs.lastReviewedOn)+'.';
  const fmtShortDate=(s)=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'));
  const compactCount=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
  function svgIcon(kind,size=12){
    const ns='http://www.w3.org/2000/svg';
    const el=document.createElementNS(ns,'svg');
    el.setAttribute('width',String(size));el.setAttribute('height',String(size));
    el.setAttribute('viewBox','0 0 24 24');el.setAttribute('fill','none');
    el.setAttribute('stroke','currentColor');el.setAttribute('stroke-linecap','round');el.setAttribute('stroke-linejoin','round');
    el.setAttribute('aria-hidden','true');
    const paths=kind==='check'
      ? [['path','M20 6 9 17l-5-5',3]]
      : [['path','m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z',2.3],['path','M12 9v4',2.3],['path','M12 17h.01',2.6]];
    for(const [name,d,sw] of paths){
      const p=document.createElementNS(ns,name);p.setAttribute('d',d);p.setAttribute('stroke-width',String(sw));el.append(p);
    }
    return el;
  }
  function niceCeil(max){
    if(!Number.isFinite(max)||max<=0)return 100;
    const exp=Math.pow(10,Math.floor(Math.log10(max)));
    const norm=max/exp;
    for(const step of [1,1.2,1.6,2,2.4,3,4,5,6,8,10]){
      if(norm<=step)return step*exp;
    }
    return 10*exp;
  }
  function fmtAxis(v){
    if(v===0)return '$0';
    if(v>=1000){
      const k=v/1000;
      return '$'+(Number.isInteger(k)?k:k.toFixed(1).replace(/\.0$/,''))+'K';
    }
    return '$'+Math.round(v);
  }
  function badge(proof,verbose=false){
    const panel=tag('details',undefined,'proof-badge');
    const sum=tag('summary');
    sum.append(svgIcon('check',12));
    if(verbose)sum.append(document.createTextNode('Verified'));
    sum.setAttribute('aria-label','Verified. Show payout and impressions screenshots.');
    sum.title='Verified: payout and impressions screenshots match this cycle';
    const evidence=tag('div',undefined,'proof-links');
    evidence.append(tag('span',integer.format(proof.verifiedImpressions)+' verified impressions'),link('Payout screenshot',proof.payoutProof),link('Impressions screenshot',proof.impressionsProof));
    panel.append(sum,evidence);return panel;
  }
  function cautionInfo(r){
    if(r.proof)return null;
    const obs=obsByKey.get(r.creator_handle.toLowerCase()+':'+r.payout_cycle);
    const amt=Number(r.payout_usd);
    const implied=obs&&obs.metric==='verified'&&obs.count>0?amt/(obs.count/1000):null;
    const isOutlier=implied!==null&&implied>verifiedMax*1.15;
    if(isOutlier){
      return {
        shortNote:'~'+rate(implied)+' / 1K claimed',
        headline:'Unverified outlier claim ('+rate(implied)+' / 1K)',
        detail:'Creator reported '+integer.format(obs.count)+' verified impressions without a matching pay-period analytics screenshot. Payout screenshots can be edited — check the source post yourself; excluded from the verified rate range.'
      };
    }
    if(amt>=5000){
      return {
        shortNote:'Payout-only screenshot',
        headline:'Unverified $5K+ payout screenshot',
        detail:'No matching pay-period verified impressions screenshot was posted. Large payout screenshots can be edited — inspect the creator’s original post directly.'
      };
    }
    return null;
  }
  function trustBadge(info,r){
    const panel=tag('details',undefined,'trust-badge');
    const sum=tag('summary');
    sum.append(svgIcon('alert',12),document.createTextNode('Trust, but verify'));
    sum.setAttribute('aria-label','Trust, but verify: '+info.headline);
    sum.title=info.headline;
    const box=tag('div',undefined,'trust-note');
    box.append(tag('strong',info.headline),tag('span',info.detail));
    if(r.receipt_media_url)box.append(link('Inspect original screenshot ↗',r.receipt_media_url));
    panel.append(sum,box);
    return panel;
  }
  function renderChart(rows,slice,start,focus=null){
    const plotHeight=216;
    const rawMax=Math.max(1,...slice.map(r=>Number(r.payout_usd)));
    const axisMax=niceCeil(rawMax);
    const topAmt=rows.length?Number(rows[0].payout_usd):0;

    const inner=tag('div',undefined,'vchart-inner');
    const body=tag('div',undefined,'vchart-body');

    const axis=tag('div',undefined,'vchart-axis');
    axis.setAttribute('aria-hidden','true');
    const grid=tag('div',undefined,'vchart-grid');
    grid.setAttribute('aria-hidden','true');
    for(const frac of [1,0.75,0.5,0.25,0]){
      const yPct=((1-frac)*100)+'%';
      const tick=tag('span',fmtAxis(axisMax*frac),'vchart-tick');
      tick.style.top=yPct;
      axis.append(tick);
      const line=tag('div',undefined,'vchart-line'+(frac===0?' is-zero':''));
      line.style.top=yPct;
      grid.append(line);
    }

    const cols=tag('ol',undefined,'vchart-cols'+(focus?' has-match':''));
    cols.style.setProperty('--cols',String(Math.min(5,Math.max(1,slice.length))));

    slice.forEach((r,idx)=>{
      const rank=start+idx+1;
      const amt=Number(r.payout_usd);
      const barPx=Math.max(6,Math.round((amt/axisMax)*plotHeight));
      const caution=cautionInfo(r);
      const isMatch=focus!==null&&idx===focus.offset;
      const isLeader=!focus&&rank===1&&sort.value==='high';
      const colClass='vbar-col'+(isMatch?' is-match':'')+(isLeader?' is-leader':'')+(r.proof?' is-verified':'')+(caution?' is-caution':'');
      const li=tag('li',undefined,colClass);

      const stage=tag('div',undefined,'vbar-stage');
      const val=tag('strong',undefined,'vbar-val');
      if(caution)val.append(svgIcon('alert',13));
      else if(r.proof)val.append(svgIcon('check',13));
      val.append(document.createTextNode(dollars.format(amt)));
      const bar=tag('div',undefined,'vbar-bar');
      bar.style.height=barPx+'px';
      bar.title='#'+rank+' @'+r.creator_handle+' · '+dollars.format(amt)+' ('+fmtDate(r.payout_cycle)+')';
      stage.append(val,bar);

      const foot=tag('div',undefined,'vbar-foot');
      const head=tag('div',undefined,'vbar-head');
      head.append(tag('span','#'+rank,'bar-rank'+(rank<=3?' rank-'+rank:'')));
      head.append(tag('span',fmtShortDate(r.payout_cycle),'vbar-cycle'));

      const handleEl=creatorLink(r.creator_handle);
      handleEl.classList.add('vbar-handle');
      handleEl.title='@'+r.creator_handle;
      foot.append(head,handleEl);

      if(focus){
        if(isMatch){
          foot.append(tag('span','Match · #'+rank,'vbar-delta is-self'));
        }else{
          const diff=amt-focus.amount;
          const sign=diff>=0?'+':'-';
          foot.append(tag('span',sign+dollars.format(Math.abs(diff)),'vbar-delta '+(diff>0?'is-plus':'is-minus')));
        }
      }

      if(r.proof){
        const perK=amt/(r.proof.verifiedImpressions/1000);
        foot.append(badge(r.proof,true));
        foot.append(tag('span',rate(perK)+' / 1K · '+compactCount.format(r.proof.verifiedImpressions),'vbar-sub is-rate'));
      }else if(caution){
        foot.append(trustBadge(caution,r));
        foot.append(tag('span',caution.shortNote,'vbar-sub is-caution'));
      }else if(!focus){
        const obs=obsByKey.get(r.creator_handle.toLowerCase()+':'+r.payout_cycle);
        if(obs&&obs.metric==='verified'){
          const perK=amt/(obs.count/1000);
          foot.append(tag('span',compactCount.format(obs.count)+' claimed (~'+rate(perK)+'/1K)','vbar-sub'));
        }else if(obs&&obs.metric==='total'){
          foot.append(tag('span',compactCount.format(obs.count)+' total views','vbar-sub'));
        }else if(sort.value==='high'&&topAmt>0){
          foot.append(tag('span',rank===1?'Top payout in view':((amt/topAmt)*100).toFixed(1)+'% of #1','vbar-sub'));
        }else{
          foot.append(tag('span',fmtDate(r.payout_cycle),'vbar-sub'));
        }
      }

      const links=tag('div',undefined,'vbar-links');
      const postLink=link('X post',r.source_post_url);
      postLink.setAttribute('aria-label','X disclosure by @'+r.creator_handle+' · '+fmtDate(r.payout_cycle));
      links.append(postLink);
      if(r.receipt_media_url)links.append(link('Receipt',r.receipt_media_url));
      if(r.proof)links.append(link('Proof',r.proof.impressionsProof));
      else if(r.supporting_source_url)links.append(link('Source',r.supporting_source_url));
      foot.append(links);

      li.append(stage,foot);
      cols.append(li);
    });

    body.append(axis,grid,cols);
    inner.append(body);
    chart.replaceChildren(inner);
  }
  function renderTable(entries){
    const frag=document.createDocumentFragment();
    entries.forEach(({row:r,rank})=>{
      const caution=cautionInfo(r);
      const tr=tag('tr'), source=tag('td'), th=tag('th');th.scope='row';
      const handle=tag('div',undefined,'who');handle.append(creatorLink(r.creator_handle));
      if(r.proof)handle.append(badge(r.proof));
      else if(caution)handle.append(trustBadge(caution,r));
      th.append(handle);source.append(link('X post',r.source_post_url));
      source.firstChild.setAttribute('aria-label','X disclosure by @'+r.creator_handle+' · '+fmtDate(r.payout_cycle));
      for(const [label,url] of [['Payout screenshot',r.receipt_media_url],['Supporting post',r.supporting_source_url]]){
        if(!url)continue;
        const evidence=tag('span',undefined,'sub');
        evidence.append(link(label,url));source.append(evidence);
      }
      tr.append(tag('td','#'+rank,'rank-col'),th,tag('td',dollars.format(r.payout_usd),'numeric'),tag('td',fmtDate(r.payout_cycle)),source);
      frag.append(tr);
    });
    tbody.replaceChildren(frag);
  }
  function update(){
    const size=view==='chart'?5:10;
    const key=q.value.trim().toLowerCase().replace(/^@/,'');
    if(btnChart&&btnTable){
      btnChart.setAttribute('aria-pressed',String(view==='chart'));
      btnTable.setAttribute('aria-pressed',String(view==='table'));
    }
    if(key){
      const pool=ledger.filter(r=>!verified.checked||r.proof);
      pool.sort((a,b)=>(Number(b.payout_usd)-Number(a.payout_usd))||b.payout_cycle.localeCompare(a.payout_cycle)||a.creator_handle.localeCompare(b.creator_handle));
      let matchIndices=[];
      for(let i=0;i<pool.length;i++)if(pool[i].creator_handle.toLowerCase()===key)matchIndices.push(i);
      if(!matchIndices.length)for(let i=0;i<pool.length;i++)if(pool[i].creator_handle.toLowerCase().startsWith(key))matchIndices.push(i);
      if(!matchIndices.length)for(let i=0;i<pool.length;i++)if(pool[i].creator_handle.toLowerCase().includes(key))matchIndices.push(i);
      if(!matchIndices.length){
        if(chart)chart.hidden=true;
        wrap.hidden=true;
        out.textContent='No '+(verified.checked?'verified ':'')+'payouts found for "@'+key+'" across all cycles.';
        prev.disabled=true;next.disabled=true;
        return;
      }
      if(view==='chart'&&chart){
        if(page>=matchIndices.length)page=matchIndices.length-1;
        const focusIdx=matchIndices[page];
        const focusRow=pool[focusIdx];
        let winStart=Math.max(0,focusIdx-2);
        let winEnd=Math.min(pool.length,winStart+5);
        if(winEnd-winStart<5)winStart=Math.max(0,winEnd-5);
        const slice=pool.slice(winStart,winEnd);
        renderChart(pool,slice,winStart,{offset:focusIdx-winStart,amount:Number(focusRow.payout_usd)});
        chart.hidden=false;wrap.hidden=true;
        const scope=verified.checked?'verified payouts':'all cycles';
        const multi=matchIndices.length>1?' · match '+(page+1)+' of '+matchIndices.length:'';
        out.textContent='@'+focusRow.creator_handle+' ('+fmtDate(focusRow.payout_cycle)+') is #'+(focusIdx+1)+' of '+integer.format(pool.length)+' ('+scope+') · ±2 by payout'+multi+'.';
        prev.disabled=page===0;next.disabled=page>=matchIndices.length-1;
      }else{
        const maxPage=Math.max(0,Math.ceil(matchIndices.length/size)-1);
        if(page>maxPage)page=maxPage;
        const start=page*size,end=Math.min(start+size,matchIndices.length);
        const entries=matchIndices.slice(start,end).map(i=>({row:pool[i],rank:i+1}));
        renderTable(entries);
        if(chart)chart.hidden=true;wrap.hidden=false;
        const scope=verified.checked?'verified payouts':'all cycles';
        out.textContent='Showing '+(start+1)+'–'+end+' of '+integer.format(matchIndices.length)+' matches across '+integer.format(pool.length)+' ('+scope+').';
        prev.disabled=page===0;next.disabled=end>=matchIndices.length;
      }
      return;
    }
    const rows=ledger.filter(r=>(!by.value||r.payout_cycle===by.value)&&(!verified.checked||r.proof));
    const direction=sort.value==='high'?-1:sort.value==='low'?1:0;
    rows.sort((a,b)=>direction*(Number(a.payout_usd)-Number(b.payout_usd))||b.payout_cycle.localeCompare(a.payout_cycle)||a.creator_handle.localeCompare(b.creator_handle));
    const maxPage=Math.max(0,Math.ceil(rows.length/size)-1);
    if(page>maxPage)page=maxPage;
    const start=page*size,end=Math.min(start+size,rows.length),slice=rows.slice(start,end);
    if(view==='chart'&&chart){
      renderChart(rows,slice,start);
      chart.hidden=!rows.length;
      wrap.hidden=true;
    }else{
      renderTable(slice.map((row,idx)=>({row,rank:start+idx+1})));
      if(chart)chart.hidden=true;
      wrap.hidden=!rows.length;
    }
    const label=view==='chart'&&start===0&&sort.value==='high'?'Top '+(end)+' of '+integer.format(rows.length)+' payouts.':'Showing '+(start+1)+'–'+end+' of '+integer.format(rows.length)+' payouts.';
    out.textContent=rows.length?label:'No payouts match these filters.';
    prev.disabled=page===0;next.disabled=end>=rows.length;
  }
  function syncFilters(){
    const url=new URL(location.href);
    if(by.value)url.searchParams.set('cycle',by.value);else url.searchParams.delete('cycle');
    if(verified.checked)url.searchParams.set('verified','1');else url.searchParams.delete('verified');
    if(view==='table')url.searchParams.set('view','table');else url.searchParams.delete('view');
    history.replaceState(null,'',url);
  }
  for(const x of [q,by,sort,verified])x.addEventListener(x===q?'input':'change',()=>{page=0;if(x===by||x===verified)syncFilters();update();});
  if(btnChart)btnChart.addEventListener('click',()=>{if(view!=='chart'){view='chart';page=0;syncFilters();update();}});
  if(btnTable)btnTable.addEventListener('click',()=>{if(view!=='table'){view='table';page=0;syncFilters();update();}});
  prev.addEventListener('click',()=>{if(page>0){page--;update();}});
  next.addEventListener('click',()=>{if(!next.disabled){page++;update();}});
  if(chart){
    chart.addEventListener('toggle',(e)=>{
      if(e.target?.tagName==='DETAILS'&&e.target.open){
        for(const d of chart.querySelectorAll('details[open]'))if(d!==e.target)d.open=false;
      }
    },true);
    document.addEventListener('click',(e)=>{
      for(const d of chart.querySelectorAll('details[open]'))if(!d.contains(e.target))d.open=false;
    });
    document.addEventListener('keydown',(e)=>{
      if(e.key==='Escape')for(const d of chart.querySelectorAll('details[open]'))d.open=false;
    });
  }
  update();
  fetch('/api/submissions',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(state=>{
    if(state&&Number.isInteger(state.pendingCount)){
      const processed=state.lastProcessedAt?fmtDate(state.lastProcessedAt.slice(0,10)):'no batches processed yet';
      $('queue-status').textContent=integer.format(state.pendingCount)+' pending · '+processed+'.';
    }
  }).catch(()=>{});
}
function renderTotals(data){
  const amounts=data.payouts.map(r=>Number(r.payout_usd)).sort((a,b)=>a-b);
  if(!amounts.length) return;
  const sum=amounts.reduce((a,b)=>a+b,0), midpoint=Math.floor(amounts.length/2);
  const med=amounts.length%2?amounts[midpoint]:(amounts[midpoint-1]+amounts[midpoint])/2;
  const cut=Math.ceil(amounts.length*.1), share=amounts.slice(-cut).reduce((a,b)=>a+b,0)/sum;
  $('total-payouts').textContent=integer.format(amounts.length);
  $('total-creators').textContent=integer.format(new Set(data.payouts.map(r=>r.creator_handle.toLowerCase())).size);
  $('total-cycles').textContent=integer.format(new Set(data.payouts.map(r=>r.payout_cycle)).size);
  $('sample-median').textContent=dollars.format(med);
  $('sample-mean').textContent=dollars.format(sum/amounts.length);
  $('sample-share').textContent=(share*100).toFixed(1)+'%';
  $('sample-note').textContent='Top 10% uses the '+integer.format(cut)+' largest payouts in this sample.';
}
const wholeDollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
function calculate(data){
  const form=$('calc'), value=$('calc-value'), result=$('estimate-output');
  const benchmark=data.verifiedRange;
  $('hero-evidence').textContent=benchmark
    ? benchmark.sampleCount+' payout windows · '+benchmark.creatorCount+' creators · X Analytics verified impressions.'
    : 'No screenshot-verified payout windows are available.';
  let lastValue=value.value;
  value.addEventListener('input',()=>{
    const before=value.value, at=value.selectionStart??before.length;
    const offset=before.slice(0,at).replace(/[\s,\$]/g,'').length;
    const formatted=formatCalculatorInput(before);
    if(formatted===null){value.value=lastValue;return;}
    if(formatted!==before){
      value.value=formatted;let caret=0,seen=0;
      while(caret<formatted.length&&seen<offset){if(formatted[caret]!==',')seen++;caret++;}
      value.setSelectionRange(caret,caret);
    }
    lastValue=formatted;
    result.replaceChildren();result.hidden=true;
  });
  form.addEventListener('submit',(e)=>{
    e.preventDefault();
    result.hidden=false;
    if(!benchmark){result.replaceChildren(tag('p','No screenshot-verified payout windows are available.','estimate-invalid'));return;}
    try{
      const formatted=formatCalculatorInput(value.value);
      if(formatted===null)throw Error('Enter a whole number of verified impressions.');
      value.value=formatted;lastValue=formatted;
      const n=Number(formatted.replaceAll(',','')), guess=estimate(benchmark,n,'payout');
      const cash=guess.low<10?dollars:wholeDollars;
      result.replaceChildren(tag('span','Estimated payout at '+integer.format(n)+' verified impressions','result-line'),
        tag('strong',cash.format(guess.low)+'–'+cash.format(guess.high),'estimate-number'),
        tag('span','Median estimate: '+cash.format(guess.mid)+' · Observed '+rate(benchmark.min)+'–'+rate(benchmark.max)+' per 1,000','result-line'));
    }catch(err){result.replaceChildren(tag('p',err.message,'estimate-invalid'));}
  });
}
async function load(){
  try {
    const r=await fetch('/api/data');if(!r.ok)throw Error();
    const data=await r.json();
    data.benchmark=benchmarkObservations(data.observations,data.payouts,data.proofs?.rows||[]);
    $('data-mode').textContent=data.dataSource==='database'?'Live database':'Archive snapshot · live database not connected';
    data.verifiedRange=rangeFor(data.benchmark,'verified');
    if($('payout-range-value')&&data.verifiedRange){
      $('payout-range-value').textContent=verifiedRateLabel(data.verifiedRange);
      $('payout-range-value').parentElement.hidden=false;
    }
    if($('total-payouts'))renderTotals(data);
    if($('same-window'))$('same-window').append(compareRows(data,true));
    if($('context-window'))$('context-window').append(compareRows(data,false));
    if($('payout-rows'))paintPayouts(data);
    if($('calc'))calculate(data);
    $('dashboard').hidden=false;
  } catch {
    $('data-mode').textContent='Saved snapshot · calculator temporarily unavailable';
    if($('calc'))$('calc').hidden=true;
  }
}
load();
