use super::{Db, Result, err, now};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs,io::{Read,Write,Seek,SeekFrom},sync::{Mutex,atomic::{AtomicBool,Ordering}},path::PathBuf};
use sha2::{Digest,Sha256};
use tauri::{Manager,State};

const SCHOOL_JSON:&str=include_str!("../data/school.json");
const RELEASE_BASE:&str="https://github.com/gaong5247-cmd/Englishapk/releases/download";
#[derive(Deserialize)]
struct SchoolPack { tag:String, families:i64,cards:Vec<SchoolCard> }
#[derive(Deserialize)]
struct SchoolCard {word:String,grade:i64,family:String,pos:String,gloss:String,locale:String,example:String,rank:i64}
fn pack()->Result<SchoolPack>{serde_json::from_str(SCHOOL_JSON).map_err(err)}
pub(crate) fn init(c:&Connection)->Result<()>{
    c.execute_batch("CREATE TABLE IF NOT EXISTS school_words(word TEXT PRIMARY KEY,grade INTEGER NOT NULL,family TEXT NOT NULL,pos TEXT NOT NULL,gloss TEXT NOT NULL,locale TEXT NOT NULL,example TEXT NOT NULL,rank INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS school_rank ON school_words(grade,rank,word);
    CREATE TABLE IF NOT EXISTS vocab_progress(scope INTEGER NOT NULL,word TEXT NOT NULL,streak INTEGER NOT NULL,due INTEGER NOT NULL,errors INTEGER NOT NULL,PRIMARY KEY(scope,word));
    CREATE INDEX IF NOT EXISTS vocab_due ON vocab_progress(scope,due,streak);
    CREATE TABLE IF NOT EXISTS vocab_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);").map_err(err)?;
    let p=pack()?;
    if p.families!=3000||p.cards.len()<3000||p.cards.iter().any(|x| !(1..=6).contains(&x.grade)||x.gloss.trim().is_empty()) {return Err("Invalid school dictionary pack".into());}
    let previous:Option<String>=c.query_row("SELECT value FROM vocab_meta WHERE key='school_tag'",[],|r|r.get(0)).optional().map_err(err)?;
    if previous.as_deref()!=Some(&p.tag) {
        let tx=c.unchecked_transaction().map_err(err)?;
        tx.execute("DELETE FROM school_words",[]).map_err(err)?;
        for x in &p.cards{
            tx.execute("INSERT INTO school_words VALUES(?,?,?,?,?,?,?,?)",params![x.word,x.grade,x.family,x.pos,x.gloss,x.locale,x.example,x.rank]).map_err(err)?;
        }
        tx.execute("INSERT INTO vocab_meta VALUES('school_tag',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",params![p.tag]).map_err(err)?;
        tx.commit().map_err(err)?;
    }
    Ok(())
}
#[derive(Default)]
pub(crate) struct Download {busy:AtomicBool,status:Mutex<String>}
fn full_path(app:&tauri::AppHandle)->Result<PathBuf>{
    let p=pack()?;
    if !p.tag.starts_with("dict-")||!p.tag.chars().all(|c|c.is_ascii_alphanumeric()||c=='-'){return Err("Invalid pack tag".into());}
    Ok(app.path().app_data_dir().map_err(err)?.join(format!("{}.sqlite",p.tag)))
}
fn attach(c:&Connection,app:&tauri::AppHandle)->Result<bool>{
    let p=full_path(app)?;
    if !p.is_file(){return Ok(false);}
    let existing:bool=c.query_row("SELECT EXISTS(SELECT 1 FROM pragma_database_list WHERE name='lex')",[],|r|r.get(0)).map_err(err)?;
    if !existing {c.execute("ATTACH DATABASE ? AS lex",params![p.to_string_lossy().as_ref()]).map_err(err)?;}
    Ok(true)
}
fn gate(c:&Connection)->Result<bool>{
    c.query_row("SELECT COUNT(*)>=3000 AND SUM(CASE WHEN COALESCE(p.streak,0)<4 THEN 1 ELSE 0 END)=0 FROM school_words s LEFT JOIN vocab_progress p ON p.scope=1 AND p.word=s.word",[],|r|r.get(0)).map_err(err)
}
#[tauri::command]
pub(crate) fn vocab_stats(app:tauri::AppHandle,db:State<'_,Db>)->Result<Value>{
    let c=db.0.lock().map_err(err)?;
    let mut st=c.prepare("SELECT s.grade,COUNT(*),SUM(CASE WHEN COALESCE(p.streak,0)>=4 THEN 1 ELSE 0 END) FROM school_words s LEFT JOIN vocab_progress p ON p.scope=1 AND p.word=s.word GROUP BY s.grade ORDER BY s.grade").map_err(err)?;
    let rows=st.query_map([],|r|Ok(json!({"grade":r.get::<_,i64>(0)?,"total":r.get::<_,i64>(1)?,"mastered":r.get::<_,i64>(2)?}))).map_err(err)?.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
    let installed=attach(&c,&app)?;
    let (words,learnable,remaining,mastered,senses)=if installed{
        let words=c.query_row("SELECT COUNT(*) FROM lex.entries",[],|r|r.get::<_,i64>(0)).map_err(err)?;
        let learnable=c.query_row("SELECT COUNT(*) FROM lex.entries WHERE gloss<>''",[],|r|r.get::<_,i64>(0)).map_err(err)?;
        let remaining=c.query_row("SELECT COUNT(*) FROM lex.entries e WHERE NOT EXISTS(SELECT 1 FROM school_words s WHERE s.word=e.word)",[],|r|r.get::<_,i64>(0)).map_err(err)?;
        let mastered=c.query_row("SELECT COUNT(*) FROM vocab_progress p JOIN lex.entries e ON e.word=p.word WHERE scope=2 AND streak>=4 AND NOT EXISTS(SELECT 1 FROM school_words s WHERE s.word=e.word)",[],|r|r.get::<_,i64>(0)).map_err(err)?;
        let senses=c.query_row("SELECT COUNT(*) FROM lex.definitions",[],|r|r.get::<_,i64>(0)).map_err(err)?;
        (words,learnable,remaining,mastered,senses)
    }else{(0,0,0,0,0)};
    Ok(json!({"grades":rows,"unlocked":gate(&c)?,"installed":installed,"words":words,"learnable":learnable,"remaining":remaining,"mastered":mastered,"senses":senses,"tag":pack()?.tag}))
}
#[derive(Serialize)]
pub(crate) struct Card {word:String,pos:String,gloss:String,locale:String,example:String,streak:i64,mode:String,options:Vec<String>}
type Raw=(String,String,String,String,String,i64);
fn raw(r:&rusqlite::Row<'_>)->rusqlite::Result<Raw>{Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?))}
fn table(scope:i64)->Result<&'static str>{match scope{1=>Ok("school_words"),2=>Ok("lex.entries"),_=>Err("Invalid vocabulary scope".into())}}
fn scope_check(c:&Connection,app:&tauri::AppHandle,scope:i64)->Result<()>{
    table(scope)?;
    if scope==2 {
        if !gate(c)?{return Err("중1~고3 필수 단어를 모두 숙달해야 합니다.".into());}
        if !attach(c,app)?{return Err("전체 사전을 먼저 설치하세요.".into());}
    }
    Ok(())
}
#[tauri::command]
pub(crate) fn vocab_next(app:tauri::AppHandle,db:State<'_,Db>,scope:i64,grade:i64)->Result<Option<Card>>{
    let c=db.0.lock().map_err(err)?;
    scope_check(&c,&app,scope)?;
    let t=table(scope)?;
    let filter=if scope==1 {"e.grade=?3"}else{"?3>=0 AND NOT EXISTS(SELECT 1 FROM school_words s WHERE s.word=e.word)"};
    let base=format!("SELECT e.word,e.pos,e.gloss,e.locale,e.example,COALESCE(p.streak,0) FROM {t} e LEFT JOIN vocab_progress p ON p.scope=?1 AND p.word=e.word WHERE e.gloss<>'' AND {filter}");
    let g=grade.clamp(1,6);
    let due=format!("{base} AND p.due<=?2 ORDER BY p.due,e.rank,e.word LIMIT 1");
    let unseen=format!("{base} AND p.word IS NULL AND ?2>=0 ORDER BY e.rank,e.word LIMIT 1");
    let found=c.query_row(&due,params![scope,now(),g],raw).optional().map_err(err)?;
    let found=match found {Some(x)=>Some(x),None=>c.query_row(&unseen,params![scope,now(),g],raw).optional().map_err(err)?};
    let Some((word,pos,gloss,locale,example,streak))=found else{return Ok(None)};
    let mode=if streak%2==0 {"spelling"}else{"meaning"}.to_string();
    let mut options=vec![gloss.clone()];
    if mode=="meaning"{
        // Narrow indexed range instead of randomly sorting a million entries.
        let sql=format!("SELECT DISTINCT gloss FROM {t} WHERE rank >= (SELECT rank FROM {t} WHERE word=?1) AND locale=?2 AND gloss<>?3 AND gloss<>'' LIMIT 24");
        let mut st=c.prepare(&sql).map_err(err)?;
        let rows=st.query_map(params![word,locale,gloss],|r|r.get::<_,String>(0)).map_err(err)?;
        for x in rows {let x=x.map_err(err)?;if !options.contains(&x){options.push(x)}if options.len()==4{break}}
        if options.len()<2 {
            let mut st=c.prepare("SELECT DISTINCT gloss FROM school_words WHERE locale=? AND gloss<>? LIMIT 8").map_err(err)?;
            for x in st.query_map(params![locale,gloss],|r|r.get::<_,String>(0)).map_err(err)? {let x=x.map_err(err)?;if !options.contains(&x){options.push(x)}if options.len()==4{break}}
        }
        // If no valid distractor exists, use a spelling recall instead.
    }
    let mode=if mode=="meaning"&&options.len()<2 {"spelling".to_string()}else{mode};
    Ok(Some(Card{word,pos,gloss,locale,example,streak,mode,options}))
}
#[tauri::command]
pub(crate) fn vocab_answer(app:tauri::AppHandle,db:State<'_,Db>,scope:i64,word:String,mode:String,answer:String)->Result<Value>{
    let mut c=db.0.lock().map_err(err)?;
    scope_check(&c,&app,scope)?;
    let t=table(scope)?;
    let tx=c.transaction().map_err(err)?;
    if scope==2&&tx.query_row("SELECT EXISTS(SELECT 1 FROM school_words WHERE word=?)",params![word],|r|r.get::<_,bool>(0)).map_err(err)? {return Err("School word".into());}
    let (gloss,streak,due,errors):(String,i64,i64,i64)=tx.query_row(&format!("SELECT e.gloss,COALESCE(p.streak,0),COALESCE(p.due,0),COALESCE(p.errors,0) FROM {t} e LEFT JOIN vocab_progress p ON p.scope=?1 AND p.word=e.word WHERE e.word=?2 AND e.gloss<>''"),params![scope,word],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?))).map_err(err)?;
    if due>now(){return Err("복습 시간이 아직 지나지 않았습니다.".into());}
    let expected=match mode.as_str(){"spelling"=>word.clone(),"meaning" if streak%2==1=>gloss.clone(),_=>return Err("Invalid answer mode".into())};
    let correct=if mode=="spelling"{answer.trim().eq_ignore_ascii_case(&expected)}else{answer.trim()==expected};
    let next=if correct{(streak+1).min(4)}else{0};
    let delay=if !correct{300}else{[0,600,86400,259200,604800][next as usize]};
    tx.execute("INSERT INTO vocab_progress VALUES(?,?,?,?,?) ON CONFLICT(scope,word) DO UPDATE SET streak=excluded.streak,due=excluded.due,errors=excluded.errors",params![scope,word,next,now()+delay,errors+if correct{0}else{1}]).map_err(err)?;
    if !correct{
        let question=if mode=="spelling"{gloss}else{word.clone()};
        tx.execute("INSERT INTO mistakes(category,question,answer,expected,explanation,created) VALUES('단어',?,?,?,?,?)",params![question,answer,expected,"뜻과 철자를 다시 확인하세요.",now()]).map_err(err)?;
    }
    tx.commit().map_err(err)?;
    Ok(json!({"correct":correct,"expected":expected,"streak":next}))
}
#[tauri::command]
pub(crate) fn vocab_lookup(app:tauri::AppHandle,db:State<'_,Db>,query:String,offset:i64)->Result<Vec<Value>>{
    let c=db.0.lock().map_err(err)?;
    let installed=attach(&c,&app)?;
    let q=format!("{}%",query.trim().replace('!',"!!").replace('%',"!%").replace('_',"!_"));
    let t=if installed{"lex.entries"}else{"school_words"};
    let mut st=c.prepare(&format!("SELECT word,pos,gloss,locale,example FROM {t} WHERE word LIKE ? ESCAPE '!' ORDER BY word LIMIT 40 OFFSET ?")).map_err(err)?;
    let rows=st.query_map(params![q,offset.max(0)],|r|Ok(json!({"word":r.get::<_,String>(0)?,"pos":r.get::<_,String>(1)?,"gloss":r.get::<_,String>(2)?,"locale":r.get::<_,String>(3)?,"example":r.get::<_,String>(4)?}))).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}
#[tauri::command]
pub(crate) fn vocab_definitions(app:tauri::AppHandle,db:State<'_,Db>,word:String,offset:i64)->Result<Vec<Value>>{
    let c=db.0.lock().map_err(err)?;
    if !attach(&c,&app)?{return Ok(vec![])}
    let mut st=c.prepare("SELECT pos,gloss,locale,source,example,tags FROM lex.definitions WHERE word=? ORDER BY locale DESC,pos,gloss LIMIT 100 OFFSET ?").map_err(err)?;
    let rows=st.query_map(params![word,offset.max(0)],|r|Ok(json!({"pos":r.get::<_,String>(0)?,"gloss":r.get::<_,String>(1)?,"locale":r.get::<_,String>(2)?,"source":r.get::<_,String>(3)?,"example":r.get::<_,String>(4)?,"tags":r.get::<_,String>(5)?}))).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}
#[derive(Deserialize)]
struct Part {name:String,bytes:u64,compressed:u64,sha256:String}
#[derive(Deserialize)]
struct Manifest {tag:String,words:i64,learnable:i64,senses:i64,sha256:String,parts:Vec<Part>}
fn status(app:&tauri::AppHandle,s:String){if let Ok(mut x)=app.state::<Download>().status.lock(){*x=s}}
#[tauri::command]
pub(crate) fn vocab_download_status(state:State<'_,Download>)->Result<Value>{
    Ok(json!({"busy":state.busy.load(Ordering::SeqCst),"message":state.status.lock().map_err(err)?.clone()}))
}
fn install(app:&tauri::AppHandle)->Result<()>{
    let dest=full_path(app)?;
    if dest.exists(){return Ok(())}
    let tag=pack()?.tag;
    let base=format!("{RELEASE_BASE}/{tag}");
    let client=reqwest::blocking::Client::builder().connect_timeout(std::time::Duration::from_secs(20)).timeout(std::time::Duration::from_secs(600)).build().map_err(err)?;
    status(app,"사전 목록 확인 중".into());
    let m:Manifest=client.get(format!("{base}/manifest.json")).send().map_err(err)?.error_for_status().map_err(err)?.json().map_err(err)?;
    if m.tag!=tag||m.words<1_000_000||m.learnable>m.words||m.senses<m.words||m.parts.is_empty()||m.parts.len()>10000||m.parts.iter().enumerate().any(|(i,p)|p.name!=format!("dictionary-{i:04}.gz")||p.bytes==0||p.bytes>64*1024*1024||p.compressed==0||p.compressed>70*1024*1024){return Err("Invalid dictionary manifest".into())}
    let temp=dest.with_extension("part");
    let mut file=fs::OpenOptions::new().create(true).read(true).write(true).open(&temp).map_err(err)?;
    let old_len=file.metadata().map_err(err)?.len();
    let mut offset=0u64;
    let mut whole=Sha256::new();
    let mut buf=vec![0u8;1024*1024];
    for (i,p) in m.parts.iter().enumerate(){
        if old_len>=offset+p.bytes{
            file.seek(SeekFrom::Start(offset)).map_err(err)?;
            let mut left=p.bytes;
            while left>0{let n=(left as usize).min(buf.len());file.read_exact(&mut buf[..n]).map_err(err)?;whole.update(&buf[..n]);left-=n as u64;}
            offset+=p.bytes;continue;
        }
        file.set_len(offset).map_err(err)?;
        file.seek(SeekFrom::Start(offset)).map_err(err)?;
        status(app,format!("전체 사전 설치 {}/{} · {:.0} MB",i+1,m.parts.len(),offset as f64/1_000_000.0));
        let response=client.get(format!("{base}/{}",p.name)).send().map_err(err)?.error_for_status().map_err(err)?;
        let mut data=Vec::with_capacity(p.compressed as usize);
        response.take(p.compressed+1).read_to_end(&mut data).map_err(err)?;
        if data.len() as u64!=p.compressed||format!("{:x}",Sha256::digest(&data))!=p.sha256{return Err("사전 데이터 검증 실패. 다시 시도하세요.".into())}
        let mut gz=flate2::read::GzDecoder::new(&data[..]).take(p.bytes+1);
        let mut count=0u64;
        loop{let n=gz.read(&mut buf).map_err(err)?;if n==0{break}count+=n as u64;if count>p.bytes{return Err("Invalid uncompressed size".into())}file.write_all(&buf[..n]).map_err(err)?;whole.update(&buf[..n]);}
        if count!=p.bytes{return Err("Incomplete dictionary part".into())}
        offset+=count;file.sync_data().map_err(err)?;
    }
    file.set_len(offset).map_err(err)?;
    file.sync_all().map_err(err)?;drop(file);
    if format!("{:x}",whole.finalize())!=m.sha256{let _=fs::remove_file(&temp);return Err("전체 사전 해시 검증 실패. 다시 설치하세요.".into());}
    status(app,"사전 데이터 검증 중".into());
    let c=Connection::open_with_flags(&temp,rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(err)?;
    let words:i64=c.query_row("SELECT COUNT(*) FROM entries",[],|r|r.get(0)).map_err(err)?;
    let senses:i64=c.query_row("SELECT COUNT(*) FROM definitions",[],|r|r.get(0)).map_err(err)?;
    let integrity:String=c.query_row("PRAGMA quick_check",[],|r|r.get(0)).map_err(err)?;
    if words!=m.words||senses!=m.senses||integrity!="ok"{return Err("사전 무결성 검사 실패".into())}
    drop(c);fs::rename(temp,dest).map_err(err)?;
    Ok(())
}
#[tauri::command]
pub(crate) async fn vocab_install(app:tauri::AppHandle)->Result<()>{
    let state=app.state::<Download>();
    if state.busy.swap(true,Ordering::SeqCst){return Err("이미 설치 중입니다.".into())}
    let cloned=app.clone();
    let result=tauri::async_runtime::spawn_blocking(move||install(&cloned)).await.map_err(err).and_then(|r|r);
    status(&app,match &result{Ok(_)=>"설치 완료".into(),Err(e)=>format!("설치 오류: {e}")});
    state.busy.store(false,Ordering::SeqCst);
    result
}
