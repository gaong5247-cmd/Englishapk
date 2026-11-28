'use strict';
const $=s=>document.querySelector(s);
const invoke=(cmd,args={})=>window.__TAURI__.core.invoke(cmd,args);
const app=$('#app'),grade=$('#grade');
const grades=['','중1','중2','중3','고1','고2','고3','수능'];
grade.value=localStorage.getItem('grade')||'1';
let page='home',generation=0,session=null,timer=null,word=null,searchOffset=0,searchQuery='',importing=false;
let model='',modelAccount='',full=localStorage.getItem('allWords')!=='false';
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n).toLocaleString('ko-KR');
function bind(id,fn){const el=document.getElementById(id);if(el)el.onclick=async()=>{try{await fn(el)}catch(e){const f=$('#feedback');if(f)f.textContent=String(e);else alert(String(e));}}}
function error(e){app.innerHTML='<section><h2>오류</h2><p>'+h(e)+'</p></section>'}
function stopTimer(){clearInterval(timer);timer=null;}
async function go(p){if(lexSession?.busy&&lexSession.phase==='test')return;if(lexSession&&['study','test'].includes(lexSession.phase)&&!confirm('진행 중인 단어 학습을 종료할까요?'))return;if(importing){alert('사전 가져오기를 먼저 완료하세요.');return}if(session&&session.mode==='exam'&&!confirm('진행 중인 시험을 종료할까요?'))return;session=null;stopTimer();resetLexSession();page=p;const token=++generation;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));try{await ({home,words,study,exam,review}[p])(token)}catch(e){if(token===generation)error(e)}}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.page));
grade.onchange=()=>{if(lexSession&&['study','test'].includes(lexSession.phase)){grade.value=localStorage.getItem('grade')||'1';alert('현재 단어 세트를 종료한 뒤 학년을 변경하세요.');return}localStorage.setItem('grade',grade.value);if(!session&&!importing)go(page)};
async function home(token){const s=await invoke('stats');const v=await invoke('vocab_stats');if(token!==generation)return;app.innerHTML='<section class="hero"><span>학교 필수 어휘</span><div class="number">'+fmt(v.grades.reduce((n,x)=>n+x.mastered,0))+' / '+fmt(v.grades.reduce((n,x)=>n+x.total,0))+'</div><p>'+ (v.unlocked?'전체 영어사전 학습이 열렸어요.':'중1~고3 어휘를 모두 숙달하세요.')+'</p><button id="start">단어 학습 계속하기</button></section><section><h2>'+grades[+grade.value]+' 학습</h2><p>문법 · 독해 · 시험 · 오답을 한곳에서</p><div class="row"><button id="g">문법·독해</button><button id="e">시험</button></div></section><section><h3>복습 대기</h3><div class="number">'+fmt(s.mistakes)+'</div><button id="r">오답 노트 열기</button></section><section><h3>ChatGPT 연결</h3><p class="muted">계정으로 로그인하고 허용된 ChatGPT 플랜 사용량을 이용합니다. API 키는 필요하지 않습니다. 학년·유형 및 문제 요청이 OpenAI에 전송됩니다.</p><div id="chatgptPanel"></div><p id="feedback"></p></section>';bind('start',()=>go('words'));bind('g',()=>go('study'));bind('e',()=>go('exam'));bind('r',()=>go('review'));await authPanel(token)}



function activeProfile(state){return state.profiles.find(p=>p.id===state.active)}
async function authPanel(token){
 const s=await invoke('chatgpt_status');if(token!==generation||!$('#chatgptPanel'))return;
 const p=activeProfile(s);
 const panel=$('#chatgptPanel');
 panel.innerHTML='<p>'+h(p?(p.email||p.name||'연결된 ChatGPT 계정'):'연결된 계정 없음')+'</p><p class="muted">'+(p?.sharing?'ChatGPT 플랜 사용 중':p?.connected?'로그인됨 · 플랜 사용 권한 필요':'계정 연결 후 지원 여부 확인')+'</p><button class="primary" id="chatgptConnect" data-oai-siwc-button '+(s.pending?'disabled':'')+'>Continue with ChatGPT</button>'+(s.pending?'<p class="good">브라우저 승인 완료 · 아직 계정 연결은 완료되지 않았습니다.</p><button class="primary wide" id="chatgptFinish">로그인 완료</button><button id="chatgptCancel">다시 로그인</button>':s.unfinished_registration?'<p class="muted">이전에 받은 계정 등록을 이어서 사용합니다.</p><button id="chatgptResetRegistration">다른 계정으로 새 등록</button>':'')+''+(s.profiles.length?'<label>저장된 계정<select id="chatgptAccount"><option value="">새 계정 연결</option>'+s.profiles.map((x,i)=>'<option value="'+h(x.id)+'" '+(x.id===s.active?'selected':'')+'>'+h((x.email||x.name||'ChatGPT')+' · 계정 '+(i+1))+'</option>').join('')+'</select></label><div class="row"><button id="chatgptSelect">계정 전환</button><button id="chatgptSignOut" '+(!p?'disabled':'')+'>로그아웃</button></div>':'')+'<div class="row"><button id="chatgptUsage">ChatGPT 사용량 관리</button><button id="chatgptNetwork">연결 진단</button></div><p id="chatgptNetworkResult" class="muted"></p>'+(p?.sharing?'<label>모델<select id="chatgptModel"><option value="">모델 목록을 불러오세요</option></select></label><button id="chatgptLoadModels">모델 목록 새로고침</button>':'');
 function feedback(message){if(token===generation&&$('#feedback'))$('#feedback').textContent=message}
 bind('chatgptConnect',async b=>{
   b.disabled=true;
   feedback('인증 서버 연결 확인 후 브라우저에서 승인하세요.');
   try{
     const result=await invoke('chatgpt_sign_in',{profileId:$('#chatgptAccount')?.value||null});
     if(token===generation){await authPanel(token);if(result.pending)feedback('브라우저 승인 완료. 로그인 완료 버튼을 누르세요.')}
   }catch(e){if(token===generation){await authPanel(token);feedback(String(e))}}
   finally{b.disabled=false}
 });
 bind('chatgptFinish',async b=>{
   b.disabled=true;
   feedback('인증 서버 연결 및 토큰 검증 중…');
   try{
      const result=await invoke('chatgpt_finish_sign_in');
      model='';modelAccount='';
      if(result.welcome)alert('ChatGPT 플랜 사용 권한이 연결되었습니다. 사용량은 ChatGPT 설정에서 관리할 수 있습니다.');
      if(token===generation){await authPanel(token);feedback('로그인 완료')}
   }catch(e){
      if(token===generation){await authPanel(token);feedback(String(e)+'\n연결 진단을 실행하거나 Wi-Fi에서 다시 시도하세요.')}
   }finally{b.disabled=false}
 });
 bind('chatgptCancel',async()=>{await invoke('chatgpt_cancel_sign_in',{forgetRegistration:false});await authPanel(token);feedback('새 인증을 시작하세요. 이전 승인 코드는 폐기했습니다.')});
 bind('chatgptResetRegistration',async()=>{
    if(!confirm('완료되지 않은 등록을 앱에서 지우고 다른 계정으로 연결할까요?'))return;
    await invoke('chatgpt_cancel_sign_in',{forgetRegistration:true});await authPanel(token);
 });
 bind('chatgptSelect',async()=>{const id=$('#chatgptAccount').value;if(!id)throw Error('저장된 계정을 선택하세요.');await invoke('chatgpt_select',{profileId:id});model='';modelAccount='';await authPanel(token)});
 bind('chatgptSignOut',async b=>{b.disabled=true;try{const r=await invoke('chatgpt_sign_out');model='';modelAccount='';if(!r.revocation_confirmed)alert('앱에서는 로그아웃했으나 OpenAI 서버의 연결 해제를 확인하지 못했습니다. ChatGPT 설정에서도 앱 연결을 해제하세요.');if(token===generation)await authPanel(token)}finally{b.disabled=false}});
 bind('chatgptUsage',()=>invoke('chatgpt_usage'));
 bind('chatgptNetwork',async b=>{
   b.disabled=true;const el=$('#chatgptNetworkResult');el.textContent='OpenAI 서버 HTTPS 연결 확인 중…';
   try{const r=await invoke('chatgpt_network_check');if(token===generation&&el.isConnected)el.textContent=r.auth+'\n'+r.api}
   catch(e){if(el.isConnected)el.textContent=String(e)}
   finally{b.disabled=false}
 });
 const load=async()=>{
   const options=await invoke('chatgpt_models');if(token!==generation||!$('#chatgptModel'))return;
   const el=$('#chatgptModel');el.replaceChildren();
   if(!options.length){el.append(new Option('사용 가능한 모델 없음',''));model='';modelAccount='';return}
   for(const x of options)el.append(new Option(x.name,x.slug));
   const preferred=options.find(x=>x.slug===model&&modelAccount===p.id)||options.find(x=>x.slug.startsWith('gpt-6.2'))||options[0];
   el.value=preferred.slug;model=el.value;modelAccount=p.id;
   el.onchange=()=>{model=el.value;modelAccount=p.id};
 };
 bind('chatgptLoadModels',load);
 if(p?.sharing){try{await load()}catch(e){if(token===generation&&$('#feedback'))$('#feedback').textContent=String(e)}}
}
let lexScope=1, lexOffset=0, lexQuery='', lexPoll=null, lexSession=null, lexStudyTimer=null;
function mixed(a){const arr=[...a];for(let i=arr.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]]}return arr}
async function words(token){
 const s=await invoke('vocab_stats');if(token!==generation)return;
 resetLexSession();
 if(!s.unlocked)lexScope=1;
 clearInterval(lexPoll);
 app.innerHTML='<section class="hero"><span>학년별 필수 어휘</span><h2>'+h(grades[Math.min(+grade.value,6)])+'</h2><p>교육과정 3,000 단어군 + 명시된 활용·파생·대체 형태</p><p class="muted">학년 배정은 교육과정의 3개 구분과 영어 사용 빈도에 기반한 앱 자체 분류입니다.</p>'+s.grades.map(x=>'<div class="row"><span>'+grades[x.grade]+'</span><strong>'+fmt(x.mastered)+' / '+fmt(x.total)+'</strong></div><progress max="'+x.total+'" value="'+x.mastered+'"></progress>').join('')+'</section><section><div class="row"><button id="schoolMode" '+(lexScope===1?'class="selected"':'')+'>학년별 단어</button><button id="fullMode" '+(lexScope===2?'class="selected"':'')+' '+(!s.unlocked?'disabled':'')+'>전체 사전 '+(!s.unlocked?'🔒':'')+'</button></div><p>'+ (s.unlocked?'전체 사전 학습이 해제되었습니다.':'모든 학년의 필수 단어를 4회 간격 복습하여 숙달하면 열립니다.')+'</p><div id="lexSettings"><div class="row"><label>단어 수<select id="lexCount"><option value="5">5개</option><option value="10" selected>10개</option><option value="20">20개</option></select></label><label>암기 시간<select id="lexTime"><option value="1">1분</option><option value="2" selected>2분</option><option value="3">3분</option><option value="5">5분</option></select></label></div><label>시험 방식<select id="lexFormat"><option value="mixed">객관식 + 직접 입력</option><option value="choice">객관식 (4지선다)</option><option value="typed">직접 입력</option></select></label><button class="primary wide" id="lexNext">암기 세트 시작</button></div><div id="lexCard"></div><p id="feedback"></p></section><section><h3>전체 영어사전 데이터팩</h3><p>'+ (s.installed?fmt(s.words)+'개 단어 형태 · '+fmt(s.senses)+'개 뜻<br>학교 외 학습 '+fmt(s.mastered)+' / '+fmt(s.remaining)+'<br>뜻이 없는 원본 항목 '+fmt(s.words-s.learnable):'설치하면 모든 원본 영어 표제어와 의미를 검색할 수 있습니다. Wi-Fi 및 충분한 저장 공간을 권장합니다.')+'</p><p class="muted">영어판·한국어판 Wiktionary / Kaikki · 사용 빈도 wordfreq · CC BY-SA / GFDL. 한국어 뜻이 없는 경우 영어 정의를 제공하며 뜻이 없는 표제어는 숙달로 처리하지 않습니다.</p><button id="lexInstall" '+(s.installed?'disabled':'')+'>'+(s.installed?'전체 사전 설치됨':'전체 사전 자동 설치')+'</button><p id="installStatus"></p></section><section><h3>사전 검색</h3><div class="row"><input id="lexSearchInput" placeholder="영어 단어"><button id="lexSearch">검색</button></div><div id="lexResults"></div><button id="lexMore" hidden>다음 결과</button></section>';
 bind('schoolMode',()=>{if(lexSession&&['study','test'].includes(lexSession.phase)&&!confirm('진행 중인 단어 학습을 종료할까요?'))return;lexScope=1;return words(generation)});
 bind('fullMode',()=>{if(s.unlocked){if(lexSession&&['study','test'].includes(lexSession.phase)&&!confirm('진행 중인 단어 학습을 종료할까요?'))return;lexScope=2;return words(generation)}});
 bind('lexNext',async b=>{if(lexScope===2&&!s.installed)throw Error('전체 사전 데이터팩을 설치하세요.');b.disabled=true;try{await lexStart()}finally{b.disabled=false}});
 bind('lexSearch',()=>{lexOffset=0;lexQuery=$('#lexSearchInput').value;return lexLookup(false)});
 bind('lexMore',()=>lexLookup(true));
 bind('lexInstall',async b=>{
   if(!confirm('대용량 전체 영어사전을 다운로드합니다. Wi-Fi와 충분한 저장공간을 확인했나요?'))return;
   b.disabled=true;
   const poll=async()=>{const el=$('#installStatus');if(el){const x=await invoke('vocab_download_status');if($('#installStatus')===el)el.textContent=x.message}};
   lexPoll=setInterval(()=>poll().catch(()=>{}),700);
   try{await invoke('vocab_install');if(page==='words')await words(generation)}finally{clearInterval(lexPoll);b.disabled=false}
 });
 const status=await invoke('vocab_download_status');
 if(status.busy&&token===generation){$('#lexInstall').disabled=true;$('#installStatus').textContent=status.message;lexPoll=setInterval(async()=>{try{if(page!=='words'){clearInterval(lexPoll);return}const x=await invoke('vocab_download_status');if($('#installStatus'))$('#installStatus').textContent=x.message;if(!x.busy){clearInterval(lexPoll);await words(generation)}}catch(e){clearInterval(lexPoll)}},900)}
}
function stopLexTimer(){clearInterval(lexStudyTimer);lexStudyTimer=null;}
function resetLexSession(){stopLexTimer();lexSession=null;}
function lexPanel(){return $('#lexCard')}
function lexFeedback(message=''){const f=$('#feedback');if(f){f.textContent=message;f.className='muted'}}
function showLexPanel(){const panel=lexPanel(),header=$('header');if(panel){const top=panel.getBoundingClientRect().top+window.scrollY-(header?.getBoundingClientRect().bottom||0)-12;window.scrollTo({top:Math.max(0,top),behavior:'smooth'})}}
function compactLexExample(example,level){const text=String(example||'').trim().replace(/\s+/g,' ');return text.length<=(level<=3?125:180)&&text.split(' ').length<=(level<=3?16:24)?text:''}
function lexPos(pos){return ({prep:'전치사',verb:'동사',noun:'명사',adj:'형용사',adv:'부사',pron:'대명사',conj:'접속사',article:'관사',det:'한정사',intj:'감탄사',num:'수사',particle:'불변화사',phrase:'구',prefix:'접두사',suffix:'접미사'})[pos]||pos}
async function lexStart(){
 const token=generation,scope=lexScope,level=Math.min(+grade.value,6);
 const count=+$('#lexCount').value,minutes=+$('#lexTime').value,format=$('#lexFormat').value;
 const cards=await invoke('vocab_batch',{scope,grade:level,count});
 if(token!==generation||scope!==lexScope||!lexPanel())return;
 lexFeedback();
 if(!cards.length){lexPanel().innerHTML='<p>현재 학습할 단어가 없습니다. 예약 복습 시간이 지나면 다시 시도하거나 다른 학년을 선택하세요.</p>';return}
 lexSession={scope,level,cards,format,minutes,index:0,flipped:false,known:new Set(),deadline:Date.now()+minutes*60000,duration:minutes*60000,phase:'study',results:[],practice:false};
 $('#lexSettings').hidden=true;
 renderLexStudy();
 showLexPanel();
}
function renderLexStudy(){
 const s=lexSession,card=s.cards[s.index],panel=lexPanel();if(!panel)return;
 panel.innerHTML='<div class="lex-stage"><div class="row lex-top"><span class="pill">암기 시간</span><strong id="lexClock" class="lex-clock"></strong></div><progress id="lexTimeBar" max="100" value="100" aria-label="남은 암기 시간"></progress><div class="row lex-top"><span class="muted">카드 '+(s.index+1)+' / '+s.cards.length+'</span><strong class="good">익힘 '+s.known.size+' / '+s.cards.length+'</strong></div><div class="lex-dots">'+s.cards.map((w,i)=>'<button class="lex-dot '+(s.known.has(w.word)?'known ':'')+(i===s.index?'current':'')+'" data-card="'+i+'" aria-label="'+(i+1)+'번 카드">'+(i+1)+'</button>').join('')+'</div><button id="lexFlip" class="lex-flash" aria-label="카드 뒤집기"><span class="muted">'+h(lexPos(card.pos))+' · '+(card.locale==='ko'?'한국어 뜻':'영어 정의')+'</span><strong class="lex-word">'+h(card.word)+'</strong>'+(s.flipped?'<span class="lex-gloss">'+h(card.gloss)+'</span>'+(compactLexExample(card.example,s.level)?'<span class="lex-example">'+h(compactLexExample(card.example,s.level))+'</span>':''):'<span class="lex-gloss muted">탭해서 뜻 확인</span>')+'<span class="muted">'+(s.flipped?'탭해서 뜻 가리기':'카드를 뒤집어 뜻 확인')+'</span></button><div class="row"><button id="lexPrev" '+(s.index===0?'disabled':'')+'>이전</button><button id="lexKnown" class="primary">'+(s.known.has(card.word)?'익힘 취소':'외웠어요 ✓')+'</button><button id="lexForward" '+(s.index===s.cards.length-1?'disabled':'')+'>다음</button></div><p id="lexStudyMessage" class="muted"></p><button class="primary wide" id="lexBeginTest" hidden>단어 시험 보기</button><button id="lexMoreTime" class="wide" hidden>30초 더 암기하기</button><button id="lexCancel" class="wide subtle">학습 설정으로 돌아가기</button></div>';
 function jump(i){s.index=i;s.flipped=false;renderLexStudy()}
 panel.querySelectorAll('[data-card]').forEach(b=>b.onclick=()=>jump(+b.dataset.card));
 bind('lexFlip',()=>{s.flipped=!s.flipped;renderLexStudy()});
 bind('lexPrev',()=>jump(s.index-1));
 bind('lexForward',()=>jump(s.index+1));
 bind('lexKnown',()=>{if(s.known.has(card.word)){s.known.delete(card.word);renderLexStudy()}else{s.known.add(card.word);if(s.index+1<s.cards.length)jump(s.index+1);else renderLexStudy()}});
 bind('lexBeginTest',()=>{if(Date.now()>=s.deadline)beginLexTest()});
 bind('lexMoreTime',()=>{s.duration=30000;s.deadline=Date.now()+30000;renderLexStudy()});
 bind('lexCancel',()=>{if(confirm('이번 암기 세트를 종료할까요?'))words(generation)});
 stopLexTimer();updateLexClock();if(Date.now()<s.deadline)lexStudyTimer=setInterval(updateLexClock,200);
}
function updateLexClock(){
 const s=lexSession;if(!s||s.phase!=='study'||!$('#lexClock')){stopLexTimer();return}
 const ms=Math.max(0,s.deadline-Date.now()),seconds=Math.ceil(ms/1000),ready=ms===0;
 $('#lexClock').textContent=ready?'시간 완료':Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
 $('#lexTimeBar').value=Math.max(0,Math.min(100,ms/s.duration*100));
 $('#lexBeginTest').hidden=!ready;$('#lexMoreTime').hidden=!ready;
 $('#lexStudyMessage').textContent=ready?'준비됐으면 시험을 시작하세요. 더 외워도 괜찮아요.':'카드를 뒤집고, 뜻을 가린 상태로 떠올려 보세요.';
 if(ready)stopLexTimer();
}
function beginLexTest(){
 const s=lexSession;stopLexTimer();
 s.phase='test';s.index=0;s.results=[];s.selected=null;s.busy=false;
 // Keep the backend-assigned meaning/spelling direction, mix the response style.
 s.questions=mixed(s.cards).map((card,i)=>{
   const options=card.mode==='spelling'?card.spelling_options:card.options;
   const choice=s.format==='choice'||(s.format==='mixed'&&i%2===0);
   return {card,choice:choice&&options.length===4,options:mixed(options)};
 });
 renderLexQuestion();showLexPanel();
}
function renderLexQuestion(){
 const s=lexSession,q=s.questions[s.index],card=q.card,spelling=card.mode==='spelling';
 s.selected=null;s.busy=false;
 lexPanel().innerHTML='<div class="lex-stage"><div class="row lex-top"><span class="pill">'+(s.practice?'오답 재시험':'단어 시험')+'</span><strong>'+(s.index+1)+' / '+s.questions.length+'</strong></div><progress max="'+s.questions.length+'" value="'+s.index+'" aria-label="시험 진행률"></progress><p class="muted">'+(spelling?'뜻을 보고 영어 단어를 '+(q.choice?'선택하세요.':'쓰세요.'):'영어 단어를 보고 뜻을 '+(q.choice?'선택하세요.':'쓰세요.'))+'</p><div class="lex-prompt"><span class="muted">'+h(lexPos(card.pos))+'</span><strong>'+h(spelling?card.gloss:card.word)+'</strong></div>'+(q.choice?q.options.map((o,i)=>'<button class="choice lex-choice" data-answer="'+i+'"><span class="lex-choice-num">'+(i+1)+'</span><span>'+h(o)+'</span></button>').join(''):'<input id="lexTyped" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="'+(spelling?'영어 철자 입력':card.locale==='ko'?'한국어 뜻 입력':'영어 뜻 입력')+'" aria-label="답안">')+'<p id="lexTestMessage" class="muted"></p><button id="lexSubmit" class="primary wide" disabled>'+(s.index+1===s.questions.length?'시험 제출':'다음 문제')+'</button><button id="lexExit" class="wide subtle">시험 종료</button></div>';
 lexPanel().querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>{
   if(s.busy)return;s.selected=q.options[+b.dataset.answer];
   lexPanel().querySelectorAll('[data-answer]').forEach(x=>x.classList.toggle('selected',x===b));$('#lexSubmit').disabled=false;
 });
 const input=$('#lexTyped');
 if(input){input.oninput=()=>{$('#lexSubmit').disabled=!input.value.trim()||s.busy};input.onkeydown=e=>{if(e.key==='Enter'&&!$('#lexSubmit').disabled)$('#lexSubmit').click()}}
 bind('lexExit',()=>{if(!s.busy&&confirm('시험을 종료할까요? 제출한 답안의 학습 기록은 유지됩니다.'))words(generation)});
 bind('lexSubmit',async b=>{
   const answer=q.choice?s.selected:input.value.trim();
   if(s.busy||!answer)return;
   s.busy=true;b.disabled=true;lexPanel().querySelectorAll('[data-answer],input').forEach(x=>x.disabled=true);
   try{
     const mode=spelling?'spelling':q.choice?'meaning':'meaning_typed';
     let r;
     if(s.practice){
       const expected=spelling?card.word:card.gloss;
       const norm=x=>String(x).trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ').toLowerCase();
       const correct=spelling?norm(answer)===norm(expected):q.choice?answer===expected:[expected,...expected.split(' / ')].some(x=>norm(x)===norm(answer));
       r={correct,expected,uncertain:!spelling&&!q.choice&&!correct,streak:card.streak};
     }else{
       r=await invoke('vocab_answer',{scope:s.scope,word:card.word,mode,answer});
     }
     if(lexSession!==s||!lexPanel())return;
     s.results.push({card,answer,...r});
     s.index++;
     if(s.index>=s.questions.length)renderLexResult();else renderLexQuestion();
   }catch(e){if(lexSession===s){$('#lexTestMessage').textContent=String(e);s.busy=false;b.disabled=false;lexPanel().querySelectorAll('[data-answer],input').forEach(x=>x.disabled=false)}}
 });
}
function renderLexResult(){
 const s=lexSession;s.phase='result';
 const score=s.results.filter(x=>x.correct).length,wrong=s.results.filter(x=>!x.correct);
 const uncertain=wrong.filter(x=>x.uncertain).length;
 lexPanel().innerHTML='<div class="lex-stage"><div class="lex-result"><span class="pill">시험 완료</span><strong class="lex-score">'+Math.round(score/s.results.length*100)+'점</strong><p>'+score+' / '+s.results.length+'개 정답</p><p>'+(wrong.length===0?'모든 단어를 맞혔어요!':'틀린 단어 '+wrong.length+'개를 다시 확인하세요.')+'</p></div>'+(s.practice?'<p class="muted">즉시 재시험은 연습용이며 간격 복습 숙달 횟수에는 추가되지 않습니다.</p>':'<p class="muted">정답과 오답은 자동 저장되며, 예약된 간격 복습을 완료하면 숙달로 인정됩니다.</p>')+(uncertain?'<p class="muted">직접 입력한 뜻 '+uncertain+'개는 등록된 사전 뜻과 일치하지 않았습니다. 다른 올바른 번역일 수 있으므로 확인하세요.</p>':'')+'<h3>답안 확인</h3>'+s.results.map(x=>'<article><strong class="'+(x.correct?'good':'bad')+'">'+(x.correct?'정답':x.uncertain?'뜻 확인 필요':'오답')+' · '+h(x.card.word)+'</strong><p>'+h(x.card.gloss)+'</p><p class="muted">내 답: '+h(x.answer)+'</p>'+(x.correct?'':'<p>정답: '+h(x.expected)+'</p>')+'</article>').join('')+(wrong.length?'<button id="lexRetry" class="primary wide">오답만 다시 암기</button>':'')+'<button id="lexNewSet" class="primary wide">새 단어 세트</button><button id="lexReview" class="wide">오답 노트</button></div>';
 bind('lexRetry',()=>{
   lexSession={scope:s.scope,level:s.level,cards:wrong.map(x=>x.card),format:s.format,minutes:1,index:0,flipped:false,known:new Set(),deadline:Date.now()+60000,duration:60000,phase:'study',results:[],practice:true};
   renderLexStudy();showLexPanel();
 });
 bind('lexNewSet',()=>words(generation));bind('lexReview',()=>go('review'));
 showLexPanel();
}
async function lexLookup(append){
 const rows=await invoke('vocab_lookup',{query:lexQuery,offset:lexOffset});
 const target=$('#lexResults');if(!target)return;if(!append)target.replaceChildren();
 for(const w of rows){const el=document.createElement('article');el.innerHTML='<strong>'+h(w.word)+'</strong><p class="muted">'+h(w.pos)+' · '+h(w.locale)+'</p><p>'+h(w.gloss||'원본에 뜻 없음')+'</p><p>'+h(w.example)+'</p><button>모든 뜻 보기</button><div></div>';const btn=el.querySelector('button'),panel=el.querySelector('div');let offset=0;btn.onclick=async()=>{try{const meanings=await invoke('vocab_definitions',{word:w.word,offset});for(const m of meanings){const item=document.createElement('p');item.textContent=m.pos+' · '+m.gloss+' ['+m.source+'] '+m.example;panel.append(item)}offset+=meanings.length;btn.textContent=meanings.length===100?'다음 뜻':'모든 뜻 확인';btn.disabled=meanings.length<100;if(!offset)panel.textContent='전체 사전 설치 후 추가 뜻을 확인하세요.'}catch(e){panel.textContent=String(e)}};target.append(el)}
 lexOffset+=rows.length;$('#lexMore').hidden=rows.length<40;
 if(!target.children.length)target.textContent='검색 결과가 없습니다.';
}
const q=(category,passage,prompt,options,correct,explanation)=>({category,passage,prompt,options,correct,explanation});
const grammar=[
[1,q('문법','','She ___ a student.',['am','is','are','be'],1,'주어 She는 3인칭 단수이므로 be동사 is를 사용한다.')],
[1,q('문법','','다음 중 어법상 맞는 문장은?',['He play soccer.','I has a pen.','They like music.','She go home.'],2,'They는 복수 주어이므로 like를 사용한다.')],
[2,q('문법','','I have lived here ___ 2020.',['for','since','during','at'],1,'since 뒤에는 시작 시점이 온다.')],
[2,q('문법','','The book ___ by many students.',['reads','is read','reading','has read'],1,'책은 읽히는 대상이므로 수동태 is read가 맞다.')],
[3,q('문법','','I know a girl ___ speaks three languages.',['which','who','where','what'],1,'사람 선행사이며 관계절의 주어이므로 who를 쓴다.')],
[3,q('문법','','If I ___ more time, I would join you.',['have','had','will have','having'],1,'가정법 과거의 if절은 과거형을 사용한다.')],
[4,q('문법','','Not only the students but also the teacher ___ ready.',['are','were','is','be'],2,'not only A but also B는 가까운 주어 B에 수를 일치시킨다.')],
[5,q('문법','','Had I known the truth, I ___ differently.',['act','acted','would act','would have acted'],3,'Had I known은 If I had known의 도치로 가정법 과거완료이다.')],
[6,q('문법','','What matters is not how much you read, but how deeply you ___.',['think','thinking','thoughtful','to think'],0,'how deeply you think는 간접의문문으로 주어 뒤 동사가 필요하다.')],
[7,q('문법','','The more information we receive, the harder it becomes ___ what is relevant.',['identify','identified','to identify','identifying'],2,'it은 가주어이고 to identify가 진주어이다.')]
];
const reading=[
[1,q('독해','Jina wanted to help her mother. She washed the dishes after dinner and put them away. Her mother thanked her.','글의 내용과 일치하는 것은?',['Jina는 저녁을 만들었다.','Jina는 설거지를 했다.','Jina는 책을 읽었다.','어머니는 집에 없었다.'],1,'She washed the dishes after dinner에서 확인할 수 있다.')],
[2,q('독해','Our school garden was once an empty space. Students planted flowers and vegetables together. Now they visit the garden during breaks and take turns watering the plants.','글의 주제로 가장 적절한 것은?',['학교 정원의 변화','꽃의 생물학적 구조','수업 시간표의 문제','운동 경기의 역사'],0,'빈 공간이 학생들이 함께 가꾸는 정원으로 바뀌었다.')],
[3,q('독해','People often avoid making mistakes, but mistakes can show us what we need to learn. A student who reviews an incorrect answer may remember the lesson better than one who only repeats easy problems.','글의 요지는?',['쉬운 문제만 반복해야 한다.','오답은 학습 방향을 알려준다.','모든 시험은 없어져야 한다.','정답을 외울 필요는 없다.'],1,'오답이 배울 내용을 알려 주고 복습이 기억을 강화한다고 주장한다.')],
[4,q('독해','When people face too many choices, they may spend more time comparing options than enjoying the results. Limiting the number of alternatives can sometimes make decisions easier and improve satisfaction.','글의 제목으로 적절한 것은?',['The History of Markets','Why More Choices Are Always Better','When Fewer Choices Help','The Cost of Learning a Language'],2,'선택지를 줄이면 결정과 만족에 도움이 될 수 있다는 내용이다.')],
[5,q('독해','A map is valuable not because it contains every detail of a landscape, but because it selects details that serve a purpose. A subway map ignores many streets yet helps passengers navigate the system. Likewise, useful explanations often depend on ___.','빈칸에 들어갈 말은?',['including every possible fact','selecting relevant information','avoiding all simplification','making every detail equally important'],1,'지도 비유는 목적에 맞는 정보 선택의 중요성을 보여 준다.')],
[6,q('독해','A community that treats every disagreement as a threat may appear united, but its members lose opportunities to revise shared assumptions. By contrast, a group that tolerates constructive criticism can identify problems before they become serious.','필자의 주장으로 적절한 것은?',['의견 차이는 모두 제거해야 한다.','건설적인 비판을 수용하는 것이 공동체에 도움이 된다.','공동체의 문제는 외부에서만 발생한다.','통일된 의견은 항상 잘못되었다.'],1,'건설적 비판이 문제를 조기에 발견하도록 돕는다는 내용이다.')],
[7,q('독해','Measurements can influence the behavior they are designed to observe. If a school rewards only the number of pages read, students may choose short and simple books to maximize their totals. The resulting statistics look impressive, yet they no longer reliably indicate the quality of reading.','밑줄에 해당하는 핵심 의미는?',['지표가 목표가 되면 원래 측정하려던 가치가 왜곡될 수 있다.','통계는 어떤 상황에서도 쓸모가 없다.','짧은 책은 항상 긴 책보다 유익하다.','학교는 읽기 활동을 평가하지 말아야 한다.'],0,'페이지 수라는 지표에 보상이 연결되면 읽기의 질과 지표 사이 관계가 약화된다.')]
];
function bank(kind){return (kind==='문법'?grammar:kind==='독해'?reading:[...grammar,...reading]).filter(([g])=>g<=+grade.value).map(([,x])=>x)}
function shuffle(a){return a.map(x=>[Math.random(),x]).sort((x,y)=>x[0]-y[0]).map(x=>x[1])}
async function study(){app.innerHTML='<section><h2>'+grades[+grade.value]+' 학습</h2><p>개념을 문제로 확인하고 오답을 다시 연습하세요.</p><div class="row"><button id="grammar">문법 연습</button><button id="reading">독해 연습</button></div></section><section><h3>ChatGPT 새 문제 생성</h3><p class="muted">ChatGPT 플랜 사용 · 홈에서 계정과 모델을 변경할 수 있습니다.</p><button id="studyUsage">사용량 관리</button><select id="kind"><option>문법</option><option>독해</option><option>혼합</option></select><select id="count"><option>5</option><option>10</option><option>15</option></select><button id="generate" class="primary">AI 문제 생성</button><p id="feedback"></p><p class="muted">AI 생성 문제는 실제 기출문제가 아니며, 정답·해설에 오류가 있을 수 있습니다.</p></section><section><h3>번역 연습 기록</h3><label>영어 원문<textarea id="original"></textarea></label><label>내 번역<textarea id="translation"></textarea></label><label>확인한 번역 / 정답<textarea id="expected"></textarea></label><button id="translationSave">번역 오답으로 저장</button></section>';bind('grammar',()=>start('문법 연습',shuffle(bank('문법')),'practice'));bind('reading',()=>start('독해 연습',shuffle(bank('독해')),'practice'));bind('studyUsage',()=>invoke('chatgpt_usage'));bind('generate',async b=>{const token=generation;b.disabled=true;$('#feedback').textContent='ChatGPT 문제 생성 중';try{const s=await invoke('chatgpt_status');const p=activeProfile(s);if(!p?.sharing)throw Error('홈에서 ChatGPT에 연결하고 플랜 사용을 승인하세요.');if(!model||modelAccount!==p.id){const models=await invoke('chatgpt_models');if(!models.length)throw Error('현재 사용 가능한 모델이 없습니다.');model=(models.find(x=>x.slug.startsWith('gpt-6.2'))||models[0]).slug;modelAccount=p.id}if(token!==generation)return;const r=await invoke('ai_questions',{model,grade:grades[+grade.value],category:$('#kind').value,count:+$('#count').value});if(token===generation)start('ChatGPT 생성 연습',r.questions,'practice')}finally{b.disabled=false}});bind('translationSave',async()=>{const question=$('#original').value.trim(),answer=$('#translation').value.trim(),expected=$('#expected').value.trim();if(!question||!answer||!expected)throw Error('원문, 내 번역, 확인한 번역을 입력하세요.');await invoke('save_mistake',{item:{category:'번역',question,answer,expected,explanation:'확인한 번역과 비교하여 차이를 복습하세요.'}});$('#original').value='';$('#translation').value='';$('#expected').value='';alert('번역 오답 저장 완료')})}
async function exam(token){const history=await invoke('exam_history');if(token!==generation)return;app.innerHTML='<section><h2>시험 연습</h2><p class="muted">초기 내장 문제는 소규모 예제입니다. 실제 수능 45문항 및 학교별 기출 시험은 아직 포함되지 않습니다.</p><div class="row"><button id="mid">중간고사 연습</button><button id="final">기말고사 연습</button></div><div class="row"><button id="mock">모의고사 연습</button><button id="csat">수능 독해 연습</button></div></section><section><h3>시험 기록</h3>'+history.map(r=>'<article>'+h(r.title)+' · '+r.score+'/'+r.total+'점</article>').join('')+'</section>';for(const [id,name,kind] of [['mid','중간고사 예제','혼합'],['final','기말고사 예제','혼합'],['mock','모의고사 예제','혼합'],['csat','수능 독해 예제','독해']])bind(id,()=>start(name,shuffle(bank(kind)),'exam'))}
function start(title,questions,mode){if(!questions.length)return;session={title,questions,mode,index:0,answers:[],selected:null,deadline:Date.now()+questions.length*90000};renderQuestion();if(mode==='exam'){stopTimer();timer=setInterval(()=>{if(!session)return;const remain=Math.max(0,Math.ceil((session.deadline-Date.now())/1000));const clock=$('#clock');if(clock)clock.textContent=Math.floor(remain/60)+':'+String(remain%60).padStart(2,'0');if(!remain)finish().catch(error)},250)}}
function renderQuestion(){const s=session,x=s.questions[s.index];s.selected=null;app.innerHTML='<section><div class="row"><span class="pill">'+h(s.title)+'</span><span id="clock"></span></div><p class="muted">'+(s.index+1)+' / '+s.questions.length+' · '+h(x.category||'AI 문제')+'</p><progress max="'+s.questions.length+'" value="'+s.index+'"></progress><p>'+h(x.passage)+'</p><h3>'+h(x.prompt)+'</h3>'+x.options.map((o,i)=>'<button class="choice" data-choice="'+i+'">'+(i+1)+'. '+h(o)+'</button>').join('')+'<p id="feedback"></p><button id="submitQ" class="primary" disabled>'+(s.mode==='exam'?'다음 / 제출':'채점')+'</button></section>';document.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{s.selected=+b.dataset.choice;document.querySelectorAll('[data-choice]').forEach(c=>c.classList.toggle('selected',c===b));$('#submitQ').disabled=false});bind('submitQ',async b=>{b.disabled=true;const idx=s.selected;if(s.mode==='practice'){s.answers.push(idx);document.querySelectorAll('[data-choice]').forEach(c=>c.disabled=true);$('#feedback').textContent=(idx===x.correct?'정답 · ':'오답 · 정답: '+x.options[x.correct]+' · ')+x.explanation;$('#feedback').className=idx===x.correct?'good':'bad';if(idx!==x.correct)await logMistake(x,idx);b.textContent='다음';b.disabled=false;b.onclick=()=>advance()}else{s.answers.push(idx);advance()}})}
async function logMistake(x,idx){await invoke('save_mistake',{item:{category:x.category||'AI 문제',question:[x.passage,x.prompt].filter(Boolean).join('\n'),answer:x.options[idx]||'미응답',expected:x.options[x.correct],explanation:x.explanation}})}
function advance(){session.index++;if(session.index>=session.questions.length)finish().catch(error);else renderQuestion()}
async function finish(){const s=session;if(!s)return;session=null;stopTimer();const score=s.questions.reduce((n,x,i)=>n+(s.answers[i]===x.correct?1:0),0);if(s.mode==='exam'){for(let i=0;i<s.questions.length;i++)if(s.answers[i]!==s.questions[i].correct)await logMistake(s.questions[i],s.answers[i]);await invoke('save_exam',{title:s.title,score,total:s.questions.length})}app.innerHTML='<section class="hero"><h2>결과</h2><div class="number">'+score+' / '+s.questions.length+'</div><p>정답률 '+Math.round(score/s.questions.length*100)+'%</p></section><section><h3>해설</h3>'+s.questions.map((x,i)=>'<article><strong>'+(i+1)+'. '+(s.answers[i]===x.correct?'정답':'오답')+'</strong><p>'+h(x.prompt)+'</p><p>정답: '+h(x.options[x.correct])+'</p><p>'+h(x.explanation)+'</p></article>').join('')+'<button id="reviewGo">오답 노트</button></section>';bind('reviewGo',()=>go('review'))}
async function review(token){const items=await invoke('mistakes');if(token!==generation)return;app.innerHTML='<section><h2>오답 노트</h2><p>'+items.length+'개 복습 대기</p>'+items.map(x=>'<article><span class="pill">'+h(x.category)+'</span><p>'+h(x.question)+'</p><p class="bad">내 답: '+h(x.answer)+'</p><details><summary>정답 및 해설 확인</summary><p>'+h(x.expected)+'</p><p>'+h(x.explanation)+'</p><button data-resolve="'+x.id+'">복습 확인</button></details></article>').join('')+'</section>';document.querySelectorAll('[data-resolve]').forEach(b=>b.onclick=async()=>{await invoke('resolve_mistake',{id:+b.dataset.resolve});review(generation).catch(error)})}
go('home');
