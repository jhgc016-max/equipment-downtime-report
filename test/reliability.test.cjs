const {test}=require('node:test'),assert=require('node:assert/strict'),R=require('../public/js/reliability.js');
const make=()=>({imported:true,equipment:[{name:'NC',process:'mach'},{name:'Robot',process:'weld'}],legends:{mach:{B:'장비고장',C:'지그교체'},weld:{B:'장비고장'}},daily:[{equipment:'NC',process:'mach',date:'2026-11-02',plan:102,run:100,down:2},{equipment:'Robot',process:'weld',date:'2026-11-02',plan:204,run:200,down:4}],history:[{id:'nc',process:'mach',start:'2026-11-02',end:'2026-11-02',equipment:['NC'],codes:['B'],down:2,repair:null},{id:'robot',process:'weld',start:'2026-11-02',end:'2026-11-02',equipment:['Robot'],codes:['B'],down:4,repair:0},{id:'jig',process:'mach',start:'2026-11-02',end:'2026-11-02',equipment:['NC'],codes:['C'],down:30}]});
test('B faults only, pooled ratios and process filters',()=>{const d=make(),a=R.analyze(d,'2026-11-01','2026-11-30');assert.equal(a.count,2);assert.equal(a.mttr,3);assert.equal(a.mtbf,150);assert.equal(R.analyze(d,'2026-11-01','2026-11-30','mach').mtbf,100);assert.equal(R.analyze(d,'2026-11-01','2026-11-30','weld').mttr,4);});
test('nonfault B legends, zero failures and missing operating hours do not invent reliability',()=>{const d=make();d.legends.weld.B='제관품 無';assert.equal(R.analyze(d,'2026-11-01','2026-11-30').count,1);d.daily=[];assert.equal(R.analyze(d,'2026-11-01','2026-11-30').mtbf,null);assert.equal(R.analyze(d,'2026-12-01','2026-12-31').mttr,null);});
test('multiple equipment splits hours and counts one failure per equipment; crossing month belongs to start month',()=>{const d=make();d.history=[{...d.history[0],equipment:['NC','Extra'],down:6,start:'2026-10-31',end:'2026-11-02'}];assert.equal(R.analyze(d,'2026-11-01','2026-11-30').count,0);const a=R.analyze(d,'2026-10-01','2026-10-31');assert.equal(a.count,2);assert.equal(a.repair,6);assert.equal(a.mttr,3);});
test('render includes annual summary equipment and source records',()=>{const html=R.render(make(),{range:{start:'2026-11-01',end:'2026-11-30'},process:'all'});for(const label of ['MTTR','MTBF','설비별 분석','원본 이력','조회 연도','평균 고장간격','data-history-process="weld"'])assert.ok(html.includes(label));assert.ok(!/NaN|Infinity/.test(html));});

test('annual view removes monthly controls and sums only B fault downtime',()=>{
 const d=make();d.daily.push({equipment:'NC',process:'mach',date:'2026-01-03',plan:40,run:10,down:30},{equipment:'NC',process:'mach',date:'2025-12-31',plan:999,run:0,down:999});
 const html=R.render(d,{range:{start:'2026-11-01',end:'2026-11-30'},process:'mach'});
 assert.ok(html.includes('2026-01-01 ~ 2026-12-31'));assert.ok(html.includes('연간 장비고장 비가동시간</span><strong>2h'));
 assert.ok(html.includes('평균 고장간격'));assert.ok(!html.includes('월별'));assert.ok(!html.includes('id="equipment-start"'));assert.ok(!html.includes('id="equipment-period"'));assert.ok(html.includes('value="2025"'));
 const next=R.render(d,{range:{start:'2025-01-01',end:'2025-12-31'},process:'mach'});assert.ok(next.includes('연간 장비고장 비가동시간</span><strong>—'));
});
test('pooled MTBF excludes no-fault and missing-data machines from numerator and denominator together',()=>{
 const d=make();d.daily=d.daily.filter(r=>r.process==='mach');d.equipment.push({name:'Healthy',process:'mach'});d.daily.push({equipment:'Healthy',process:'mach',date:'2026-11-02',run:900,down:0,plan:900});
 const a=R.analyze(d,'2026-01-01','2026-12-31');assert.equal(a.mtbf,100);assert.equal(a.run,100);assert.equal(a.mtbfCount,1);assert.equal(a.targetCount,1);assert.equal(a.noFault,1);assert.equal(a.missing,1);assert.equal(a.count,2);assert.equal(a.repair,6);
 const html=R.render(d,{range:{start:'2026-01-01',end:'2026-12-31'},process:'all'});assert.ok(html.includes('100h'));assert.ok(html.includes('고장 1건'));
});
