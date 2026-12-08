const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../public/js/trend-print.js');
const data={imported:true,equipment:[{name:'NC',process:'mach'},{name:'Robot',process:'weld'}],history:[],daily:[{date:'2026-12-01',equipment:'NC',process:'mach',plan:10,run:9,down:1},{date:'2026-12-01',equipment:'Robot',process:'weld',plan:20,run:16,down:4}]};
test('combined print separates machining above robots on a single A4 landscape page',()=>{const html=P.build(data,'2026-12-01','2026-12-31','month','all');assert.equal((html.match(/<section>/g)||[]).length,2);assert.ok(html.indexOf('<h2>NC 가공')<html.indexOf('<h2>용접 로봇'));assert.ok(html.includes('90%'));assert.ok(html.includes('80%'));assert.ok(!html.includes('83.3%'));assert.ok(html.includes('size:A4 landscape'));assert.ok(!/NaN|undefined/.test(html));});
test('single process and clipped weekly range respect chosen print dates',()=>{const html=P.build(data,'2026-12-01','2026-12-02','week','mach');assert.equal((html.match(/<section>/g)||[]).length,1);assert.ok(html.includes('90%'));assert.ok(!html.includes('<h2>용접 로봇'));});
test('daily print labels every date and every daily value without Chinese abbreviations',()=>{
 const daily=Array.from({length:30},(_,i)=>({date:'2026-11-'+String(i+1).padStart(2,'0'),equipment:'NC',process:'mach',plan:100+i,run:99+i,down:1}));
 const html=P.build({...data,daily},'2026-11-01','2026-11-30','day','mach');
 assert.equal((html.match(/class="date-label"/g)||[]).length,30);assert.equal((html.match(/class="plan-value"/g)||[]).length,0);assert.equal((html.match(/class="down-value"/g)||[]).length,0);
 for(let i=1;i<=30;i++)assert.ok(html.includes('11-'+String(i).padStart(2,'0')));
 assert.ok(html.includes('>101</td>'));assert.ok(html.includes('>1</td>'));assert.ok(html.includes('기준시간 : H'));assert.ok(!html.includes('>50%</text>'));assert.ok(!html.includes('>0%</text>'));assert.ok(!html.includes('계획 101h'));assert.ok(!html.includes('비가동 1h'));assert.ok(!/[\u4e00-\u9fff]/u.test(html));
});

test('print aligns chart to date table, removes downtime notes and colors machining plan green',()=>{
 const html=P.build(data,'2026-12-01','2026-12-03','day','all'),nc=html.split('<section>')[1],robot=html.split('<section>')[2];
 assert.ok(!html.includes('비가동 내역'));assert.ok(!html.includes('비가동 범례'));
 assert.ok(nc.includes('fill="#16a34a"'));assert.ok(robot.includes('fill="#3b82f6"'));
 assert.ok(html.includes('preserveAspectRatio="none"'));assert.ok(html.includes('th:first-child{width:6%}'));
 // SVG begins at 6% (72 / 1200), with chart and table using identical buckets.
 const bars=[...nc.matchAll(/<rect x="([\d.]+)"[^>]+width="([\d.]+)"[^>]+fill="#16a34a"/g)];
 assert.equal(bars.length,1);assert.ok(Math.abs((Number(bars[0][1])+Number(bars[0][2])+2)-260)<0.01);
 assert.ok(html.includes('background:#ffff00'));assert.ok(html.includes('background:#f8cbad'));assert.ok(html.includes('background:#ddebf7'));
});
test('Saturday and Sunday dates and weekday text are red while weekdays remain normal',()=>{
 const html=P.build(data,'2026-12-04','2026-12-07','day','mach');
 for(const text of ['12/05','12/06','토','일'])assert.ok(html.includes('<span class="weekend">'+text+'</span>'));
 assert.ok(html.includes('<span>12/04</span>'));assert.ok(html.includes('<span>금</span>'));assert.ok(html.includes('.weekend{color:#dc2626'));
});
