/* Public shared workspace; ChatGPT credentials never enter this module. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const config = window.DowntimeSyncConfig || {};
  const localReader = document.body?.dataset?.localReader === 'true';
  let localSaving = false;
  let client, store, adapter = window.OperationSync, applying = false, connected = false, timer, polling;
  function say(text) { $('sync-status').textContent = text; }
  function state(s) {
    say(s.message); $('sync-conflict').hidden = !s.conflict;
    $('sync-now').disabled = !store;
  }
  function settings() { try { return JSON.parse(localStorage.getItem('build-2611-11.settings') || '{}'); } catch { return {}; } }
  function current() { return adapter ? adapter.get() : store?.current() || { version: 1, files: [], settings: settings() }; }
  function apply(value) {
    applying = true;
    try { localStorage.setItem('build-2611-11.settings', JSON.stringify(value.settings)); if (adapter) adapter.apply(value); }
    finally { applying = false; }
  }
  async function attach() {
    connected = false;
    clearInterval(polling);
    const local = adapter ? adapter.get() : { version: 1, files: [], settings: settings() };
    store = new window.DowntimeSync.Store({
      storage: localStorage, apply, status: state,
      remote: {
        async read(_user, knownRevision) {
          if (Number.isInteger(knownRevision)) {
            const meta = await client.from('downtime_shared_workspace').select('revision').eq('id', 'public').maybeSingle();
            if (meta.error) throw meta.error;
            if (!meta.data || meta.data.revision === knownRevision) return null;
          }
          const { data, error } = await client.from('downtime_shared_workspace').select('revision,payload,updated_at').eq('id', 'public').maybeSingle();
          if (error) throw error; return data;
        },
        async write(revision, payload) {
          const { data, error } = await client.rpc('save_shared_downtime_workspace', { expected_revision: revision, workspace: payload });
          if (error) throw error; return data;
        }
      }
    });
    await store.connect('public-shared-v1', local);
    connected = true;
    polling = setInterval(() => { if (connected) store.poll(); }, 15000);
  }
  async function sdk() {
    if (window.supabase) return window.supabase;
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/dist/umd/supabase.js';
      script.onload = () => resolve(window.supabase); script.onerror = () => reject(new Error('SDK download failed'));
      document.head.appendChild(script);
    });
  }
  function backup(value, name) {
    if (!value) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
    a.download = name + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function connectionError(error){
    const code=String(error?.code||''),message=String(error?.message||'');
    if(/fetch|network|load failed|ENOTFOUND/i.test(message))return new Error('클라우드 서버에 연결할 수 없습니다. 인터넷 연결과 Supabase 프로젝트의 실행 상태(일시중지 여부) 및 프로젝트 주소를 확인하세요.');
    if(code==='PGRST301'||/JWT|API key/i.test(message))return new Error('클라우드 인증 설정을 확인해야 합니다. 관리자에게 문의하세요.');
    if(code==='42P01'||code==='PGRST205')return new Error('클라우드 자료 테이블이 없습니다. Supabase 동기화 설정을 확인하세요.');
    return new Error('클라우드 자료를 불러오지 못했습니다. 연결 및 자료 접근 권한을 확인하세요.');
  }
  async function readShared() {
    if(!client)throw new Error('클라우드 연결이 준비되지 않았습니다. 페이지를 새로고침한 뒤 다시 시도하세요.');
    const {data,error}=await client.from('downtime_shared_workspace').select('revision,payload,updated_at').eq('id','public').maybeSingle();
    if(error)throw connectionError(error);
    return data;
  }
  async function refreshReader() {
    const cloud=await readShared();
    if(cloud)localStorage.setItem('build-2611-11.settings',JSON.stringify(cloud.payload.settings));
    say('클라우드 연결됨');
  }
  async function sendReaderScan(scan) {
    if(!client)throw new Error('클라우드 연결 준비 중입니다. 잠시 후 다시 시도하세요.');
    if(localSaving)throw new Error('동기화가 진행 중입니다.');
    localSaving=true;
    try {
      const cloud=await readShared();
      const plan=window.DowntimeSync.prepareScan(cloud?.payload||{version:1,files:[],settings:{}},scan);
      if(plan.alreadySaved){say('이미 동기화된 자료입니다.');return true;}
      if(plan.duplicates.length){
        const details=plan.duplicates.map(d=>d.date+' · '+d.rows+'행 · '+d.files.join(', ')).join('\n');
        if(!window.confirm('같은 날짜의 기존 자료가 있습니다.\n\n'+details+'\n\n해당 날짜의 기존 행을 삭제하고 새 스캔본으로 교체할까요? 다른 날짜는 유지됩니다. 취소하면 전송하지 않습니다.'))return false;
      }
      const {data,error}=await client.rpc('save_shared_downtime_workspace',{expected_revision:cloud?.revision||0,workspace:plan.payload});
      if(error)throw new Error('동기화에 실패했습니다. 읽은 값은 화면에 남아 있습니다. 다시 시도하세요.');
      if(!data?.ok)throw new Error('다른 PC에서 자료를 변경했습니다. 다시 동기화를 눌러 최신 자료를 확인하세요.');
      say('클라우드 동기화 완료');return true;
    } finally {localSaving=false;}
  }
  async function init() {
    const panel = document.createElement('section'); panel.className = 'card'; panel.id = 'cloud-sync';
    panel.innerHTML = `<h2 style="margin-top:0">공개 자료 자동 동기화</h2>
      <p class="sub">이메일 인증 없이 확인한 작업일보·엑셀 자료와 기준 설정을 모든 PC·공개 사이트에서 함께 사용합니다. 누구나 공유 자료를 보고 수정할 수 있습니다. 원본 PDF·사진은 업로드하지 않습니다. PDF 읽기는 PC에서 ChatGPT로 로그인하세요.</p>
      <p><span id="sync-status" role="status">공개 자료 연결 중…</span></p>
      <div class="btnrow"><button class="btn" id="sync-now" type="button" disabled>지금 동기화</button></div>
      <div class="warn" id="sync-conflict" hidden><b>어느 자료를 사용할까요?</b><p>자동으로 덮어쓰지 않았습니다. 교체 전 이 PC 자료와 클라우드 자료를 내려받아 비교할 수 있습니다.</p><div class="btnrow"><button class="btn" id="sync-local-copy" type="button">이 PC 백업(JSON)</button><button class="btn" id="sync-cloud-copy" type="button">클라우드 백업(JSON)</button><button class="btn" id="sync-use-cloud" type="button">클라우드 자료 사용</button><button class="btn" id="sync-use-local" type="button">이 PC 자료로 저장</button></div></div>`;
    const mount = document.querySelector('[data-cloud-sync-mount]');
    if (mount?.appendChild) { panel.className = 'panel operation-sync'; mount.appendChild(panel); }
    else document.querySelector('main .wrap').prepend(panel);
    if(localReader){panel.className='card reader-sync';panel.innerHTML='<p><span id="sync-status" role="status">클라우드 연결 중…</span></p><button class="btn" id="sync-now" type="button" disabled>연결 새로고침</button>';}
    if (mount?.appendChild) {
      panel.innerHTML = '<div><h2>클라우드 자료 사용</h2><p class="sub">공유된 최신 자료를 불러와 분석합니다.</p><p id="sync-status" role="status">연결 준비 중…</p></div><div class="sync-actions"><button id="sync-now" type="button" disabled>클라우드 자료 사용</button><button id="delete-date-data" type="button">날짜 데이터 삭제</button><button id="reset-cloud-data" class="danger" type="button">클라우드 자료 전체 초기화</button></div>';
      $('sync-now').onclick = async () => {
        try { say('클라우드 자료를 불러오는 중…'); const cloud = await readShared(); if (!cloud) { say('등록된 클라우드 자료가 없습니다.'); return; } adapter?.apply(cloud.payload); say('클라우드 자료를 사용합니다.'); }
        catch(e) { say(e.message||'자료를 반영하지 못했습니다. 기존 화면 자료는 유지됩니다.'); }
      };
    }
    $('sync-now').disabled = true;
    if (!config.url || !config.publishableKey) { say('관리자가 Supabase 프로젝트를 연결하면 사용할 수 있습니다. 현재는 이 PC에서만 작업합니다.'); return; }
    try {
      const url = new URL(config.url);
      if (url.protocol !== 'https:' || !(/^sb_publishable_/.test(config.publishableKey) || /^eyJ/.test(config.publishableKey))) throw new Error('Invalid public configuration');
      if (/^eyJ/.test(config.publishableKey)) {
        const claims = JSON.parse(atob(config.publishableKey.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (claims.role !== 'anon') throw new Error('Use an anon or publishable key');
      }
      const lib = await sdk();
      client = lib.createClient(config.url, config.publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      if (mount?.appendChild) { $('sync-now').disabled = false; say('클라우드 자료를 불러올 수 있습니다.'); return; }
      if(localReader){
        $('sync-now').disabled=false;
        $('sync-now').onclick=()=>refreshReader().catch(e=>say(e.message));
        await refreshReader();return;
      }
      $('sync-now').onclick = () => store?.poll();
      $('sync-use-cloud').onclick = async () => { if (window.confirm('이 PC 화면을 클라우드 자료로 교체할까요?')) await store.resolve('cloud'); };
      $('sync-use-local').onclick = async () => { if (window.confirm('현재 이 PC 자료로 클라우드를 교체할까요? 다른 PC에도 반영됩니다.')) await store.resolve('local'); };
      $('sync-local-copy').onclick = () => backup(store?.current(), '이-PC-동기화백업');
      $('sync-cloud-copy').onclick = () => backup(store?.conflict?.payload, '클라우드-동기화백업');
      await attach();
      window.addEventListener('online', () => store?.poll());
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') store?.poll(); });
    } catch { say('동기화 초기화 실패. 공개 프로젝트 URL·키와 인터넷 연결을 확인하세요.'); }
  }
  window.CloudSync = {
    async refreshAnalysis(){
      const cloud=await readShared();
      if(!cloud)throw new Error('등록된 클라우드 자료가 없습니다.');
      const decoded=window.OperationSync.decode(cloud.payload),errors=window.OperationCore.validate(decoded);
      if(errors.length)throw new Error('최신 자료를 확인해야 합니다: '+errors.join(' / '));
      window.OperationSync.apply(cloud.payload);
      return decoded;
    },
    async previewWorkspaceReset(){
      if(!client)throw new Error('클라우드 연결 준비 후 다시 시도하세요.');
      const cloud=await readShared();if(!cloud)throw new Error('초기화할 클라우드 자료가 없습니다.');
      const current=window.OperationSync.decode(cloud.payload);
      return {revision:cloud.revision,equipmentCount:current.equipment.length,dailyCount:current.daily.length,historyCount:current.history.length};
    },
    async confirmWorkspaceReset(preview){
      if(!client)throw new Error('클라우드에 연결되어 있지 않습니다.');
      const workspace={version:1,files:[],settings:{}};
      const {data,error}=await client.rpc('save_shared_downtime_workspace',{expected_revision:preview.revision,workspace});
      if(error)throw new Error('초기화에 실패했습니다. 다시 확인 후 시도하세요.');
      if(!data?.ok)throw new Error('다른 PC에서 자료가 변경되었습니다. 초기화 대상을 다시 확인하세요.');
      localStorage.removeItem('equipment.sync.v1:public-shared-v1');
      localStorage.removeItem('build-2611-11.settings');
      localStorage.removeItem('build-2611-11.scan');
      window.OperationSync.apply(workspace);say('클라우드 자료를 전체 초기화했습니다.');
    },
    async previewDateDeletion(date,process,equipment){
      if(!client)throw new Error('클라우드 연결 준비 후 다시 시도하세요.');
      const cloud=await readShared();if(!cloud)throw new Error('저장된 클라우드 자료가 없습니다.');
      const result=window.OperationCore.deleteDate(window.OperationSync.decode(cloud.payload),date,process,equipment);
      return {...result,revision:cloud.revision,settings:cloud.payload.settings};
    },
    async confirmDateDeletion(preview){
      if(!client)throw new Error('클라우드에 연결되어 있지 않습니다.');
      const workspace=window.DowntimeSync.snapshot({version:1,settings:preview.settings,files:[{id:'operation-analysis',name:'가동 비가동 누적 자료',sheets:[{name:'분석자료',type:'operation-v1',aoa:[[JSON.stringify(preview.data)]]}]}]});
      const {data,error}=await client.rpc('save_shared_downtime_workspace',{expected_revision:preview.revision,workspace});
      if(error)throw new Error('삭제에 실패했습니다. 다시 조회 후 시도하세요.');
      if(!data?.ok)throw new Error('다른 PC에서 자료가 변경되었습니다. 삭제 대상을 다시 확인하세요.');
      window.OperationSync.apply(workspace);say('선택한 날짜 자료를 삭제했습니다.');
    },
    async updateHistory(original,record){
      if(!client)throw new Error('클라우드 연결 준비 후 다시 시도하세요.');
      const cloud=await readShared();if(!cloud)throw new Error('클라우드 자료가 없습니다.');
      const current=window.OperationSync.decode(cloud.payload);
      const index=current.history.findIndex(r=>r.id===original.id&&r.process===original.process&&r.start===original.start);
      if(index<0||JSON.stringify(current.history[index])!==JSON.stringify(original))throw new Error('이력이 변경되었습니다. 클라우드 자료를 새로 불러온 뒤 수정하세요.');
      current.history[index]=record;
      for(const name of record.equipment)if(!current.equipment.some(e=>e.name===name&&e.process===record.process))current.equipment.push({name,process:record.process});
      const errors=window.OperationCore.validate(current);if(errors.length)throw new Error(errors.join('\n'));
      const workspace=window.DowntimeSync.snapshot({version:1,settings:cloud.payload.settings,files:[{id:'operation-analysis',name:'가동 비가동 누적 자료',sheets:[{name:'분석자료',type:'operation-v1',aoa:[[JSON.stringify(current)]]}]}]});
      const {data,error}=await client.rpc('save_shared_downtime_workspace',{expected_revision:cloud.revision,workspace});
      if(error||!data?.ok)throw new Error('다른 PC의 변경 또는 연결 오류로 저장하지 못했습니다. 다시 불러온 뒤 수정하세요.');
      window.OperationSync.apply(workspace);return current;
    },
    async saveAnalysis(incoming) {
      if(!client)throw new Error('클라우드 연결이 준비되지 않았습니다. 잠시 후 다시 등록하세요.');
      for(let attempt=0;attempt<3;attempt++){
        const cloud=await readShared();
        const previous=cloud?.payload?window.OperationSync.decode(cloud.payload):{equipment:[],daily:[],history:[]};
        const merged=window.OperationCore.mergeData(previous,incoming);
        const errors=window.OperationCore.validate(merged);if(errors.length)throw new Error(errors.join('\n'));
        const workspace=window.DowntimeSync.snapshot({version:1,settings:cloud?.payload?.settings||{},files:[{id:'operation-analysis',name:'가동 비가동 누적 자료',sheets:[{name:'분석자료',type:'operation-v1',aoa:[[JSON.stringify(merged)]]}]}]});
        const {data,error}=await client.rpc('save_shared_downtime_workspace',{expected_revision:cloud?.revision||0,workspace});
        if(error)throw new Error('클라우드 저장에 실패했습니다. 기존 자료는 유지됩니다. 다시 시도하세요.');
        if(data?.ok){window.OperationSync.apply(workspace);say('등록 자료를 클라우드에 저장했습니다.');return merged;}
      }
      throw new Error('다른 PC에서 자료를 변경 중입니다. 잠시 후 다시 등록하세요.');
    },
    register(value) { adapter = value; },
    changed() {
      if (applying || !connected) return;
      try { store.change(current()); clearTimeout(timer); timer = setTimeout(() => store.flush(), 1000); } catch (e) { say(e.message); }
    },
    async addScan(scan) {
      if(localReader)return sendReaderScan(scan);
      if (!connected) return false;
      const value = store.current();
      if (!value.files.some(f => f.id === scan.id)) value.files.push({ id: scan.id, name: scan.name, sheets: [{ name: '비가동일보', type: 'form', aoa: scan.aoa }] });
      store.change(value); await store.flush(); return true;
    }
  };
  init();
})();
