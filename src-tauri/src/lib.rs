use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{Manager, State};

mod lexicon;
mod chatgpt;

type Result<T> = std::result::Result<T, String>;
struct Db(Mutex<Connection>);
fn err(e: impl std::fmt::Display) -> String { e.to_string() }
fn now() -> i64 { SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() as i64 }
fn open_db(path: &std::path::Path) -> Result<Connection> {
    let c = Connection::open(path).map_err(err)?;
    c.execute_batch("PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS senses(
      id INTEGER PRIMARY KEY, word TEXT NOT NULL, pos TEXT NOT NULL, gloss TEXT NOT NULL,
      locale TEXT NOT NULL, source TEXT NOT NULL, example TEXT NOT NULL DEFAULT '', grade INTEGER,
      UNIQUE(word,pos,gloss,locale,source)
    );
    CREATE INDEX IF NOT EXISTS senses_word ON senses(word);
    CREATE INDEX IF NOT EXISTS senses_grade ON senses(grade);
    CREATE TABLE IF NOT EXISTS mastery(id INTEGER PRIMARY KEY REFERENCES senses(id), streak INTEGER NOT NULL, due INTEGER NOT NULL, errors INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS mastery_due ON mastery(due);
    CREATE TABLE IF NOT EXISTS mistakes(id INTEGER PRIMARY KEY, category TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, expected TEXT NOT NULL, explanation TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS exams(id INTEGER PRIMARY KEY, title TEXT NOT NULL, score INTEGER NOT NULL, total INTEGER NOT NULL, created INTEGER NOT NULL);").map_err(err)?;
    let seed = [
      ("apple","noun","사과",1),("arrive","verb","도착하다",1),("borrow","verb","빌리다",1),
      ("improve","verb","개선하다",2),("instead","adverb","대신에",2),("although","conjunction","비록 ~이지만",2),
      ("consider","verb","고려하다",3),("experience","noun","경험",3),("prevent","verb","막다, 예방하다",3),
      ("consequence","noun","결과",4),("maintain","verb","유지하다",4),("significant","adjective","중요한, 상당한",4),
      ("derive","verb","얻다, 유래하다",5),("conventional","adjective","전통적인, 관습적인",5),("undergo","verb","겪다",5),
      ("ambiguous","adjective","모호한",6),("inherent","adjective","내재된",6),("plausible","adjective","그럴듯한",6),
      ("meticulous","adjective","꼼꼼한",7),("ubiquitous","adjective","어디에나 있는",7),("ephemeral","adjective","덧없는, 일시적인",7)
    ];
    for (w,p,g,l) in seed {
      c.execute("INSERT OR IGNORE INTO senses(word,pos,gloss,locale,source,grade) VALUES(?,?,?,'ko','EnglishAPK starter',?)",params![w,p,g,l]).map_err(err)?;
    }
    Ok(c)
}
#[derive(Serialize)]
struct Sense { id:i64, word:String, pos:String, gloss:String, locale:String, source:String, example:String, streak:i64 }
fn sense(r:&rusqlite::Row<'_>) -> rusqlite::Result<Sense> {
    Ok(Sense{id:r.get(0)?,word:r.get(1)?,pos:r.get(2)?,gloss:r.get(3)?,locale:r.get(4)?,source:r.get(5)?,example:r.get(6)?,streak:r.get(7)?})
}
const SELECT: &str = "SELECT s.id,s.word,s.pos,s.gloss,s.locale,s.source,s.example,COALESCE(m.streak,0) FROM senses s LEFT JOIN mastery m ON s.id=m.id";
#[tauri::command]
fn stats(db:State<'_,Db>) -> Result<Value> {
    let c=db.0.lock().map_err(err)?;
    let count=|sql:&str| c.query_row(sql,[],|r|r.get::<_,i64>(0)).map_err(err);
    Ok(json!({
      "words":count("SELECT COUNT(DISTINCT word) FROM senses")?,
      "senses":count("SELECT COUNT(*) FROM senses")?,
      "learnable":count("SELECT COUNT(*) FROM senses WHERE gloss<>''")?,
      "mastered":count("SELECT COUNT(*) FROM mastery WHERE streak>=4")?,
      "masteredWords":count("SELECT COUNT(*) FROM (SELECT s.word FROM senses s LEFT JOIN mastery m ON m.id=s.id GROUP BY s.word HAVING MIN(CASE WHEN s.gloss<>'' THEN COALESCE(m.streak,0) ELSE 0 END)>=4)")?,
      "mistakes":count("SELECT COUNT(*) FROM mistakes WHERE resolved=0")?
    }))
}
#[tauri::command]
fn lookup(db:State<'_,Db>,query:String,offset:i64) -> Result<Vec<Sense>> {
    let c=db.0.lock().map_err(err)?;
    let q=format!("{}%",query.trim().replace('!',"!!").replace('%',"!%").replace('_',"!_"));
    let mut st=c.prepare(&format!("{SELECT} WHERE s.word LIKE ? ESCAPE '!' ORDER BY s.word,s.id LIMIT 50 OFFSET ?")).map_err(err)?;
    let rows=st.query_map(params![q,offset.max(0)],sense).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}
#[tauri::command]
fn next_word(db:State<'_,Db>,grade:i64,full:bool) -> Result<Option<Sense>> {
    let c=db.0.lock().map_err(err)?;
    c.query_row(&format!("{SELECT} WHERE s.gloss<>'' AND (? OR (s.grade IS NOT NULL AND s.grade<=?)) AND (m.id IS NULL OR m.due<=?) ORDER BY CASE WHEN m.id IS NULL THEN 1 ELSE 0 END, COALESCE(m.due,0),s.id LIMIT 1"),params![full,grade,now()],sense).optional().map_err(err)
}
#[tauri::command]
fn grade_word(db:State<'_,Db>,id:i64,answer:String) -> Result<Value> {
    let mut c=db.0.lock().map_err(err)?;
    let tx=c.transaction().map_err(err)?;
    let (word,gloss,streak,errors):(String,String,i64,i64)=tx.query_row("SELECT s.word,s.gloss,COALESCE(m.streak,0),COALESCE(m.errors,0) FROM senses s LEFT JOIN mastery m ON m.id=s.id WHERE s.id=? AND s.gloss<>''",params![id],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?))).map_err(err)?;
    let correct=word.trim().eq_ignore_ascii_case(answer.trim());
    let next=if correct{(streak+1).min(4)}else{0};
    let delay=if !correct { 300 } else {[0,600,86400,259200,604800][next as usize]};
    tx.execute("INSERT INTO mastery VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET streak=excluded.streak,due=excluded.due,errors=excluded.errors",params![id,next,now()+delay,errors+if correct{0}else{1}]).map_err(err)?;
    if !correct {
      tx.execute("INSERT INTO mistakes(category,question,answer,expected,explanation,created) VALUES('단어',?,?,?,?,?)",params![gloss,answer,word,"뜻과 품사를 다시 확인하고 철자를 입력하세요.",now()]).map_err(err)?;
    }
    tx.commit().map_err(err)?;
    Ok(json!({"correct":correct,"word":word,"streak":next,"due":now()+delay}))
}
fn strings(v:&Value)->Vec<String> { v.as_array().map(|a|a.iter().filter_map(|x|x.as_str().map(str::to_owned)).collect()).unwrap_or_default() }
#[tauri::command]
fn import_batch(db:State<'_,Db>,lines:Vec<String>,edition:String)->Result<Value> {
    if lines.len()>500 {return Err("최대 500줄씩 전송하세요.".into());}
    let (locale,source)=match edition.as_str() {
      "ko"=>("ko","Wiktionary 한국어판 / Kaikki"),
      "en"=>("en","Wiktionary 영어판 / Kaikki"),
      _=>return Err("지원하지 않는 사전 판본".into())
    };
    let mut c=db.0.lock().map_err(err)?;
    let tx=c.transaction().map_err(err)?;
    let mut imported=0; let mut skipped=0; let mut invalid=0; let mut records=0; let mut existing=0; let mut missing=0;
    {
      let mut st=tx.prepare("INSERT OR IGNORE INTO senses(word,pos,gloss,locale,source,example) VALUES(?,?,?,?,?,?)").map_err(err)?;
      for line in lines {
        if line.trim().is_empty(){continue}
        let v:Value=match serde_json::from_str(&line){Ok(v)=>v,Err(_)=>{invalid+=1;continue}};
        if v["lang_code"].as_str()!=Some("en"){skipped+=1;continue}
        let word=match v["word"].as_str(){Some(w) if !w.trim().is_empty()=>w,_=>{invalid+=1;continue}};
        records+=1;
        let pos=v["pos"].as_str().unwrap_or("unknown");
        let senses=v["senses"].as_array().cloned().unwrap_or_default();
        let mut found=false;
        for s in senses {
          let mut gloss=strings(&s["glosses"]);
          if gloss.is_empty(){gloss=strings(&s["raw_glosses"]);}
          if gloss.is_empty(){continue}
          let g=gloss.join(" / ");
          if g.trim().is_empty(){continue}
          let ex=s["examples"].as_array().and_then(|a|a.first()).and_then(|e|e["text"].as_str()).unwrap_or("");
          found=true;
          let n=st.execute(params![word,pos,g,locale,source,ex]).map_err(err)?;
          imported+=n; existing+=1-n;
        }
        if !found {
          missing+=1;
          let n=st.execute(params![word,pos,"",locale,source,""]).map_err(err)?;
          imported+=n; existing+=1-n;
        }
      }
    }
    tx.commit().map_err(err)?;
    Ok(json!({"imported":imported,"existing":existing,"skipped":skipped,"invalid":invalid,"records":records,"missing":missing}))
}
#[derive(Deserialize,Serialize)]
struct Mistake {category:String,question:String,answer:String,expected:String,explanation:String}
#[tauri::command]
fn save_mistake(db:State<'_,Db>,item:Mistake)->Result<()> {
    let c=db.0.lock().map_err(err)?;
    c.execute("INSERT INTO mistakes(category,question,answer,expected,explanation,created) VALUES(?,?,?,?,?,?)",params![item.category,item.question,item.answer,item.expected,item.explanation,now()]).map_err(err)?;
    Ok(())
}
#[tauri::command]
fn mistakes(db:State<'_,Db>)->Result<Vec<Value>>{
    let c=db.0.lock().map_err(err)?;
    let mut st=c.prepare("SELECT id,category,question,answer,expected,explanation FROM mistakes WHERE resolved=0 ORDER BY id DESC").map_err(err)?;
    let rows=st.query_map([],|r|Ok(json!({"id":r.get::<_,i64>(0)?,"category":r.get::<_,String>(1)?,"question":r.get::<_,String>(2)?,"answer":r.get::<_,String>(3)?,"expected":r.get::<_,String>(4)?,"explanation":r.get::<_,String>(5)?}))).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}
#[tauri::command]
fn resolve_mistake(db:State<'_,Db>,id:i64)->Result<()> {
    db.0.lock().map_err(err)?.execute("UPDATE mistakes SET resolved=1 WHERE id=?",params![id]).map_err(err)?;Ok(())
}
#[tauri::command]
fn save_exam(db:State<'_,Db>,title:String,score:i64,total:i64)->Result<()> {
    if total<=0 || score<0 || score>total{return Err("잘못된 시험 점수".into());}
    db.0.lock().map_err(err)?.execute("INSERT INTO exams(title,score,total,created) VALUES(?,?,?,?)",params![title,score,total,now()]).map_err(err)?;Ok(())
}
#[tauri::command]
fn exam_history(db:State<'_,Db>)->Result<Vec<Value>>{
    let c=db.0.lock().map_err(err)?;
    let mut st=c.prepare("SELECT title,score,total,created FROM exams ORDER BY id DESC LIMIT 100").map_err(err)?;
    let rows=st.query_map([],|r|Ok(json!({"title":r.get::<_,String>(0)?,"score":r.get::<_,i64>(1)?,"total":r.get::<_,i64>(2)?,"created":r.get::<_,i64>(3)?}))).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}
#[tauri::command]
async fn ai_questions(app:tauri::AppHandle,model:String,grade:String,category:String,count:u8)->Result<Value>{
    if !["중1","중2","중3","고1","고2","고3","수능"].contains(&grade.as_str())||!["문법","독해","혼합"].contains(&category.as_str())||model.trim().is_empty() {return Err("학년, 유형, ChatGPT 모델을 확인하세요.".into());}
    if count==0||count>15{return Err("한 번에 1~15문제씩 생성합니다.".into());}
    let prompt=format!("한국 영어교육용 {} 수준 {} 문제 {}개를 독창적으로 만들어라. 지문과 영어 문장은 자연스럽고 사실 오류 없이 작성하며, 문제와 해설은 한국어로 작성한다. 각 문제에는 정확히 하나의 정답이 있어야 한다. JSON 객체의 questions 배열만 반환. 각 요소는 category, passage, prompt, options(문자열 4~5개), correct(0부터 시작하는 정답 인덱스), explanation(정답 근거 및 오답 이유) 필드를 가진다. 독해 유형은 목적, 제목, 요지, 빈칸 추론, 순서, 삽입, 내용 일치 등을 섞는다. 문법은 어법, 영작, 시제, 관계사 등 수준에 맞게 섞는다.",grade,category,count);
    let content=chatgpt::generate(app,model,prompt).await?;
    let text=content.trim();
    let text=text.strip_prefix("```json").or_else(||text.strip_prefix("```")).and_then(|s|s.strip_suffix("```")).unwrap_or(text).trim();
    let result:Value=serde_json::from_str(text).map_err(|_|"ChatGPT 문제 JSON 형식 오류")?;
    let qs=result["questions"].as_array().ok_or("문제 배열 누락")?;
    if qs.len()!=count as usize || qs.iter().any(|q|{
      let opts=q["options"].as_array();
      let valid=opts.map(|o| {
        let mut unique=std::collections::HashSet::new();
        (4..=5).contains(&o.len()) && o.iter().all(|x| x.as_str().map(|s|!s.trim().is_empty()&&unique.insert(s.trim().to_lowercase())).unwrap_or(false)) &&
        q["correct"].as_u64().map(|i|i<o.len() as u64).unwrap_or(false)
      }).unwrap_or(false);
      !valid||q["prompt"].as_str().map(|s|s.trim().is_empty()).unwrap_or(true)||q["explanation"].as_str().map(|s|s.trim().is_empty()).unwrap_or(true)
    }) {return Err("AI 문제의 형식이 올바르지 않습니다. 다시 생성하세요.".into());}
    Ok(result)
}
#[cfg_attr(mobile,tauri::mobile_entry_point)]
pub fn run(){
    tauri::Builder::default().plugin(tauri_plugin_opener::init()).manage(chatgpt::AuthLock::default()).setup(|app|{
      let dir=app.path().app_data_dir()?;
      std::fs::create_dir_all(&dir)?;
      let c=open_db(&dir.join("study.db")).map_err(std::io::Error::other)?;
      lexicon::init(&c).map_err(std::io::Error::other)?;
      app.manage(lexicon::Download::default());
      app.manage(Db(Mutex::new(c)));Ok(())
    }).invoke_handler(tauri::generate_handler![stats,lookup,next_word,grade_word,import_batch,save_mistake,mistakes,resolve_mistake,save_exam,exam_history,ai_questions,chatgpt::chatgpt_status,chatgpt::chatgpt_network_check,chatgpt::chatgpt_sign_in,chatgpt::chatgpt_finish_sign_in,chatgpt::chatgpt_cancel_sign_in,chatgpt::chatgpt_select,chatgpt::chatgpt_sign_out,chatgpt::chatgpt_usage,chatgpt::chatgpt_models,lexicon::vocab_stats,lexicon::vocab_batch,lexicon::vocab_next,lexicon::vocab_answer,lexicon::vocab_lookup,lexicon::vocab_definitions,lexicon::vocab_install,lexicon::vocab_download_status])
      .run(tauri::generate_context!()).expect("EnglishAPK failed");
}
