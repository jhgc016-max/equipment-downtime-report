(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./operation-core.js'));else root.Reliability=factory(root.OperationCore);})(typeof window!=='undefined'?window:this,function(C){
'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),f=x=>x==null?'—':x.toLocaleString('ko-KR',{maximumFractionDigits:2}),hours=x=>f(x)+(x==null?'':'h');
function analyze(data,start,end,process='all'){
 const selected=p=>process==='all'||p===process;
 const eligible=r=>r.codes?.includes('B')&&(data.legends?.[r.process]?.B||C.codes[r.process]?.B)==='장비고장';
 const records=data.history.filter(r=>selected(r.process)&&r.start>=start&&r.start<=end&&eligible(r));
 const rows=records.flatMap((r,index)=>[...new Set(r.equipment)].map(name=>({...r,equipmentName:name,event:index,allocated:Number.isFinite(r.down)&&r.down>=0?r.down/r.equipment.length:null})));
 const registry=new Map();for(const e of data.equipment.filter(e=>selected(e.process)))registry.set(e.process+'|'+e.name,{name:e.name,process:e.process});
 for(const r of rows)registry.set(r.process+'|'+r.equipmentName,{name:r.equipmentName,process:r.process});
 const equipment=[...registry.values()].map(e=>{
 const daily=data.daily.filter(r=>r.equipment===e.name&&r.process===e.process&&r.date>=start&&r.date<=end),faults=rows.filter(r=>r.equipmentName===e.name&&r.process===e.process),known=faults.filter(r=>r.allocated!=null);
 const run=daily.length&&daily.every(r=>Number.isFinite(r.run)&&r.run>=0)?daily.reduce((s,r)=>s+r.run,0):null,repair=known.reduce((s,r)=>s+r.allocated,0);
 return {...e,count:faults.length,known:known.length,run,repair,mttr:known.length?repair/known.length:null,mtbf:faults.length&&run!=null?run/faults.length:null};
 }).filter(e=>e.run!=null||e.count);
 const count=rows.length,known=rows.filter(r=>r.allocated!=null).length,repair=equipment.reduce((s,e)=>s+e.repair,0),missing=equipment.filter(e=>e.count&&e.run==null).length;
 const targets=equipment.filter(e=>e.count>0&&e.run!=null),mtbfCount=targets.reduce((s,e)=>s+e.count,0),noFault=equipment.filter(e=>!e.count).length;
 const run=targets.length?targets.reduce((s,e)=>s+e.run,0):null;
 return {rows,equipment,originalCount:records.length,count,known,repair,run,missing,mtbfCount,noFault,targetCount:targets.length,mttr:known?repair/known:null,mtbf:mtbfCount&&run!=null?run/mtbfCount:null};
}
function table(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';}
function render(data,state){
 const year=state.range.start.slice(0,4),start=year+'-01-01',end=year+'-12-31',process=state.process||'all',a=analyze(data,start,end,process);
 const years=[...new Set([year,...data.daily.map(r=>r.date.slice(0,4)),...data.history.map(r=>r.start.slice(0,4))])].filter(y=>/^\d{4}$/.test(y)).sort();
 let html='<div class="panel-head"><h2>MTTR·MTBF 분석</h2><span class="badge">MTTR·MTBF: B 장비고장 기준</span></div><div class="controls reliability-controls"><label>조회 연도 <select id="reliability-year">'+years.map(y=>'<option value="'+y+'" '+(year===y?'selected':'')+'>'+y+'년</option>').join('')+'</select></label><span class="muted">'+start+' ~ '+end+' · 연간 집계</span></div><div class="segment report-process-tabs">'+[['all','종합'],['mach','NC'],['weld','로봇']].map(([p,label])=>'<button data-history-process="'+p+'" class="'+(process===p?'selected':'')+'" aria-pressed="'+(process===p)+'">'+label+'</button>').join('')+'</div>';
 html+='<div class="reliability-kpis">'+[['연간 평균 수리시간 · MTTR',hours(a.mttr),'수리시간 '+hours(a.repair)+' ÷ 시간 확인 '+a.known+'건'],['연간 평균 고장간격 · MTBF',hours(a.mtbf),'대상 '+a.targetCount+'대 · 가동시간 '+hours(a.run)+' ÷ 고장 '+a.mtbfCount+'건'],['장비별 고장 발생',a.count+'건','원본 이력 '+a.originalCount+'건 · 복수 설비는 장비별 1건'],['연간 장비고장 비가동시간',hours(a.known?a.repair:null),'B 장비고장 이력만 합산']].map(x=>'<div class="mini-panel"><span class="muted">'+x[0]+'</span><strong>'+x[1]+'</strong><p class="muted">'+x[2]+'</p></div>').join('')+'</div>';
 html+='<details class="note"><summary>계산 기준과 데이터 확인</summary><p>MTTR·MTBF는 연간 합계 시간과 건수로 계산하며 월평균의 단순 평균이 아닙니다. 장비고장 비가동시간 카드는 B 장비고장 이력의 시간만 합산합니다. 고장 발생일이 조회연도에 속하고 범례 B가 장비고장인 이력만 사용합니다. 고장 이외의 범례는 건수·수리시간에서 제외합니다. MTBF는 고장 이력과 가동시간이 모두 있는 설비만 대상으로 가동시간 합계 ÷ 해당 설비의 고장 건수로 계산합니다. 고장 없는 설비와 가동시간 누락 설비는 분자·분모에서 함께 제외합니다.</p><p>복수 설비 이력은 설비마다 고장 1건으로 세고 원본 시간을 균등 배분합니다. 월 경계를 넘는 이력은 발생월에 전체 시간을 반영합니다. MTTR은 시간 확인 이력만 계산하며, 수리시간 누락 '+(a.count-a.known)+'건 · 가동자료 누락으로 MTBF 제외 '+a.missing+'대 · 고장 없음으로 제외 '+a.noFault+'대입니다.</p><p>고장 0건은 MTBF를 0 또는 무한대로 표시하지 않습니다. MTTR은 낮을수록, MTBF는 높을수록 좋습니다. 현재 범례가 B=장비고장이 아닌 공정의 B 이력은 제외됩니다.</p><a href="https://www.ibm.com/think/topics/mttr" target="_blank" rel="noopener">MTTR 계산 기준</a> · <a href="https://www.ibm.com/think/topics/mtbf" target="_blank" rel="noopener">MTBF 계산 기준</a></details>';
 html+='<h3 class="report-section-title">설비별 분석</h3>'+table(['공정','설비','고장(건)','가동시간(h)','수리시간(h)','MTTR(h)','평균 고장간격 · MTBF(h)'],a.equipment.sort((x,y)=>y.count-x.count||y.repair-x.repair).map(e=>[C.names[e.process],esc(e.name),e.count,f(e.run),f(e.repair),f(e.mttr),f(e.mtbf)]));
 html+='<h3 class="report-section-title">B 장비고장 원본 이력 · '+a.originalCount+'건</h3>'+table(['발생일','종료일','공정','설비','고장부위','현상·원인','조치내용','설비별 수리(h)'],a.rows.sort((x,y)=>x.start.localeCompare(y.start)).map(r=>[esc(r.start),esc(r.end),C.names[r.process],esc(r.equipmentName),esc(r.part),esc(r.cause),esc(r.action),f(r.allocated)]));
 if(!a.count)html+='<p class="note">선택 기간에 B 장비고장 이력이 없습니다.</p>';
 return html;
}
return {analyze,render};
});