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
async function go(p){if(importing){alert('사전 가져오기를 먼저 완료하세요.');return}if(session&&session.mode==='exam'&&!confirm('진행 중인 시험을 종료할까요?'))return;session=null;stopTimer();page=p;const token=++generation;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));try{await ({home,words,study,exam,review}[p])(token)}catch(e){if(token===generation)error(e)}}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.page));
grade.onchange=()=>{localStorage.setItem('grade',grade.value);if(!session&&!importing)go(page)};
async function home(token){const s=await invoke('stats');const v=await invoke('vocab_stats');if(token!==generation)return;app.innerHTML='<section class="hero"><span>학교 필수 어휘</span><div class="number">'+fmt(v.grades.reduce((n,x)=>n+x.mastered,0))+' / '+fmt(v.grades.reduce((n,x)=>n+x.total,0))+'</div><p>'+ (v.unlocked?'전체 영어사전 학습이 열렸어요.':'중1~고3 어휘를 모두 숙달하세요.')+'</p><button id="start">단어 학습 계속하기</button></section><section><h2>'+grades[+grade.value]+' 학습</h2><p>문법 · 독해 · 시험 · 오답을 한곳에서</p><div class="row"><button id="g">문법·독해</button><button id="e">시험</button></div></section><section><h3>복습 대기</h3><div class="number">'+fmt(s.mistakes)+'</div><button id="r">오답 노트 열기</button></section><section><h3>ChatGPT 연결</h3><p class="muted">계정으로 로그인하고 허용된 ChatGPT 플랜 사용량을 이용합니다. API 키는 필요하지 않습니다. 학년·유형 및 문제 요청이 OpenAI에 전송됩니다.</p><div id="chatgptPanel"></div><p id="feedback"></p></section>';bind('start',()=>go('words'));bind('g',()=>go('study'));bind('e',()=>go('exam'));bind('r',()=>go('review'));await authPanel(token)}



function activeProfile(state){return state.profiles.find(p=>p.id===state.active)}
async function authPanel(token){
 const s=await invoke('chatgpt_status');if(token!==generation||!$('#chatgptPanel'))return;
 const p=activeProfile(s);
 const panel=$('#chatgptPanel');
 panel.innerHTML='<p>'+h(p?(p.email||p.name||'연결된 ChatGPT 계정'):'연결된 계정 없음')+'</p><p class="muted">'+(p?.sharing?'ChatGPT 플랜 사용 중':p?.connected?'로그인됨 · 플랜 사용 권한 필요':'계정 연결 후 지원 여부 확인')+'</p><button class="primary" id="chatgptConnect" data-oai-siwc-button>Continue with ChatGPT</button>'+(s.profiles.length?'<label>저장된 계정<select id="chatgptAccount"><option value="">새 계정 연결</option>'+s.profiles.map((x,i)=>'<option value="'+h(x.id)+'" '+(x.id===s.active?'selected':'')+'>'+h((x.email||x.name||'ChatGPT')+' · 계정 '+(i+1))+'</option>').join('')+'</select></label><div class="row"><button id="chatgptSelect">계정 전환</button><button id="chatgptSignOut" '+(!p?'disabled':'')+'>로그아웃</button></div>':'')+'<div class="row"><button id="chatgptUsage">ChatGPT 사용량 관리</button><button id="chatgptNetwork">연결 진단</button></div><p id="chatgptNetworkResult" class="muted"></p>'+(p?.sharing?'<label>모델<select id="chatgptModel"><option value="">모델 목록을 불러오세요</option></select></label><button id="chatgptLoadModels">모델 목록 새로고침</button>':'');
 bind('chatgptConnect',async b=>{
   b.disabled=true;$('#feedback').textContent='브라우저에서 ChatGPT 로그인을 완료한 뒤 돌아오세요.';
   try{const result=await invoke('chatgpt_sign_in',{profileId:$('#chatgptAccount')?.value||null});model='';modelAccount='';if(result.welcome)alert('ChatGPT 플랜을 사용합니다. 지원되는 요청은 계정의 사용량 또는 크레딧을 이용합니다. ChatGPT 설정에서 사용량을 관리할 수 있습니다.');if(token===generation)await authPanel(token)}
   finally{b.disabled=false}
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
let lexScope=1, lexCurrent=null, lexOffset=0, lexQuery='', lexPoll=null;
function mixed(a){const arr=[...a];for(let i=arr.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]]}return arr}
async function words(token){
 const s=await invoke('vocab_stats');if(token!==generation)return;
 if(!s.unlocked)lexScope=1;
 clearInterval(lexPoll);
 app.innerHTML='<section class="hero"><span>학년별 필수 어휘</span><h2>'+h(grades[Math.min(+grade.value,6)])+'</h2><p>교육과정 3,000 단어군 + 명시된 활용·파생·대체 형태</p><p class="muted">학년 배정은 교육과정의 3개 구분과 영어 사용 빈도에 기반한 앱 자체 분류입니다.</p>'+s.grades.map(x=>'<div class="row"><span>'+grades[x.grade]+'</span><strong>'+fmt(x.mastered)+' / '+fmt(x.total)+'</strong></div><progress max="'+x.total+'" value="'+x.mastered+'"></progress>').join('')+'</section><section><div class="row"><button id="schoolMode" '+(lexScope===1?'class="selected"':'')+'>학년별 단어</button><button id="fullMode" '+(lexScope===2?'class="selected"':'')+' '+(!s.unlocked?'disabled':'')+'>전체 사전 '+(!s.unlocked?'🔒':'')+'</button></div><p>'+ (s.unlocked?'전체 사전 학습이 해제되었습니다.':'모든 학년의 필수 단어를 4회 간격 복습하여 숙달하면 열립니다.')+'</p><button class="primary" id="lexNext">학습 시작</button><div id="lexCard"></div><p id="feedback"></p></section><section><h3>전체 영어사전 데이터팩</h3><p>'+ (s.installed?fmt(s.words)+'개 단어 형태 · '+fmt(s.senses)+'개 뜻<br>학교 외 학습 '+fmt(s.mastered)+' / '+fmt(s.remaining)+'<br>뜻이 없는 원본 항목 '+fmt(s.words-s.learnable):'설치하면 모든 원본 영어 표제어와 의미를 검색할 수 있습니다. Wi-Fi 및 충분한 저장 공간을 권장합니다.')+'</p><p class="muted">영어판·한국어판 Wiktionary / Kaikki · 사용 빈도 wordfreq · CC BY-SA / GFDL. 한국어 뜻이 없는 경우 영어 정의를 제공하며 뜻이 없는 표제어는 숙달로 처리하지 않습니다.</p><button id="lexInstall" '+(s.installed?'disabled':'')+'>'+(s.installed?'전체 사전 설치됨':'전체 사전 자동 설치')+'</button><p id="installStatus"></p></section><section><h3>사전 검색</h3><div class="row"><input id="lexSearchInput" placeholder="영어 단어"><button id="lexSearch">검색</button></div><div id="lexResults"></div><button id="lexMore" hidden>다음 결과</button></section>';
 bind('schoolMode',()=>{lexScope=1;return words(generation)});
 bind('fullMode',()=>{if(s.unlocked){lexScope=2;return words(generation)}});
 bind('lexNext',()=>{if(lexScope===2&&!s.installed)throw Error('전체 사전 데이터팩을 설치하세요.');return lexNext()});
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
async function lexNext(){
 const card=await invoke('vocab_next',{scope:lexScope,grade:Math.min(+grade.value,6)});
 lexCurrent=card;$('#feedback').textContent='';
 if(!card){$('#lexCard').innerHTML='<p>현재 풀 수 있는 항목이 없습니다. 다른 학년을 학습하거나 예약 복습 시간이 지나면 다시 시도하세요.</p>';return}
 const spelling=card.mode==='spelling',scope=lexScope;
 function test(){
 $('#lexCard').innerHTML='<article><p class="muted">'+h(card.pos)+' · '+(card.locale==='ko'?'한국어 뜻':'영어 뜻')+' · 숙달 '+card.streak+'/4</p><h3>'+h(spelling?card.gloss:card.word)+'</h3>'+(spelling?'<input id="lexAnswer" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="영어 철자 입력"><button id="lexSubmit" class="primary">채점</button>':mixed(card.options).map((o,i)=>'<button class="choice lex-option" data-index="'+i+'">'+h(o)+'</button>').join(''))+'</article>';
 let busy=false;
 const submit=async answer=>{
  if(busy||!answer.trim())return;busy=true;
  $('#lexCard').querySelectorAll('button').forEach(x=>x.disabled=true);
  try{
   const r=await invoke('vocab_answer',{scope,word:card.word,mode:card.mode,answer});
   if(lexCurrent!==card||!$('#lexCard'))return;
   $('#feedback').textContent=(r.correct?'정답 · ':'오답 · 정답: ')+r.expected+' · 숙달 '+r.streak+'/4';
   $('#feedback').className=r.correct?'good':'bad';
   $('#lexCard').insertAdjacentHTML('beforeend','<p>'+h(card.word)+' — '+h(card.gloss)+'</p><p class="muted">'+h(card.example)+'</p><button id="lexContinue" class="primary">다음 단어</button>');
   bind('lexContinue',lexNext);
  }catch(e){busy=false;$('#lexCard')?.querySelectorAll('button').forEach(x=>x.disabled=false);if($('#feedback'))$('#feedback').textContent=String(e)}
 };
 if(spelling){bind('lexSubmit',()=>submit($('#lexAnswer').value));$('#lexAnswer').onkeydown=e=>{if(e.key==='Enter')$('#lexSubmit').click()};$('#lexAnswer').focus()}
 else $('#lexCard').querySelectorAll('.lex-option').forEach(b=>b.onclick=()=>submit(b.textContent))
 }
 if(card.streak===0){
  $('#lexCard').innerHTML='<article><p class="muted">먼저 익히기 · '+h(card.pos)+'</p><h2>'+h(card.word)+'</h2><p>'+h(card.gloss)+'</p><p class="muted">'+h(card.example)+'</p><button id="lexRecall" class="primary">뜻과 철자를 익혔어요 · 시험 시작</button></article>';
  bind('lexRecall',test);
 }else test();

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
