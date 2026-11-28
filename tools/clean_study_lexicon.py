#!/usr/bin/env python3
"""Choose usable study definitions without deleting source headwords or source senses."""
import argparse, collections, gzip, hashlib, itertools, json, pathlib, re, sqlite3, tempfile
from deduplicate_lexicon import check_school

HANGUL=re.compile(r"[가-힣ㄱ-ㅎㅏ-ㅣ]")
REFERENCE=re.compile(r"(?:위키백과|위키피디아|위키낱말사전|위키문헌)\s*(?:영문판|영어판|국문판|한국어판|출처|참조|문서)|(?:영문판|영어판|한국어판)\s+(?:위키백과|위키낱말사전)|(?:출처|참고\s*문헌|참조|예문\s*출처|인용)\s*[:：]|(?:source|citation|reference|see also)\s*[:：]|https?://|www\.|<ref\b|\{\{|\[\[",re.I)
RARE={"archaic","obsolete","rare","dated","historical","nonstandard","misspelling","form-of","alternative-of","dialectal"}
# Short, original teaching glosses/examples for especially frequent function words.
# Existing dictionary definitions remain untouched; each editorial definition is identified.
CORE={
 "to":("prep","~로 / ~에게 / ~까지","I go to school. — 나는 학교에 간다."),
 "the":("article","그 / 특정한 대상을 나타내는 정관사","Close the door. — 그 문을 닫아라."),
 "a":("article","하나의 / 어떤 (부정관사)","I have a dog. — 나는 개 한 마리가 있다."),
 "an":("article","하나의 / 어떤 (모음 소리 앞의 부정관사)","She eats an apple. — 그녀는 사과를 먹는다."),
 "of":("prep","~의 / ~에 속하는 / ~중의","a cup of tea — 차 한 잔"),
 "in":("prep","~안에 / ~에서 / ~에","The book is in my bag. — 책은 내 가방 안에 있다."),
 "on":("prep","~위에 / ~에 (요일·날짜)","The cup is on the table. — 컵은 탁자 위에 있다."),
 "at":("prep","~에 / ~에서 (시각·지점)","Meet me at noon. — 정오에 나를 만나."),
 "for":("prep","~을 위해 / ~동안 / ~을 향해","This gift is for you. — 이 선물은 네 것이다."),
 "with":("prep","~와 함께 / ~을 가지고 / ~을 사용하여","Come with me. — 나와 함께 가자."),
 "from":("prep","~에서부터 / ~로부터","I am from Korea. — 나는 한국 출신이다."),
 "by":("prep","~옆에 / ~에 의해 / ~까지 / ~으로","I go by bus. — 나는 버스로 간다."),
 "and":("conj","그리고 / ~와","I like apples and pears. — 나는 사과와 배를 좋아한다."),
 "or":("conj","또는 / 그렇지 않으면","Tea or coffee? — 차 아니면 커피?"),
 "but":("conj","그러나 / 하지만","It is cold but sunny. — 춥지만 햇빛이 난다."),
 "be":("verb","~이다 / ~에 있다 / ~한 상태이다","Be careful. — 조심해."),
 "is":("verb","~이다 / ~에 있다 (be의 3인칭 단수 현재형)","She is happy. — 그녀는 행복하다."),
 "are":("verb","~이다 / ~에 있다 (be의 현재형)","They are friends. — 그들은 친구다."),
 "am":("verb","~이다 / ~에 있다 (I와 쓰는 be의 현재형)","I am ready. — 나는 준비됐다."),
 "was":("verb","~이었다 / ~에 있었다 (be의 과거형)","I was tired. — 나는 피곤했다."),
 "were":("verb","~이었다 / ~에 있었다 (be의 과거형)","We were late. — 우리는 늦었다."),
 "have":("verb","가지다 / 먹다 / 경험하다","I have a pen. — 나는 펜이 있다."),
 "has":("verb","가지다 / 먹다 (have의 3인칭 단수 현재형)","He has a bike. — 그는 자전거가 있다."),
 "do":("verb","하다 / 행하다","Do your homework. — 숙제를 해라."),
 "does":("verb","하다 (do의 3인칭 단수 현재형)","She does her best. — 그녀는 최선을 다한다."),
 "did":("verb","했다 (do의 과거형)","I did my homework. — 나는 숙제를 했다."),
 "it":("pron","그것 / 그것을","It is mine. — 그것은 내 것이다."),
 "you":("pron","너 / 당신 / 너희","You can try. — 너도 해 볼 수 있어."),
 "as":("prep","~로서 / ~처럼","She works as a nurse. — 그녀는 간호사로 일한다."),
}

def bad_reason(gloss,word=""):
    g=(gloss or "").strip()
    if not g:return "empty"
    if REFERENCE.search(g):return "citation_or_source"
    if re.match(r"^[,，;；:：.。·、]\s*",g):return "dangling_punctuation"
    if re.fullmatch(r"[_\s\W]+",g,flags=re.UNICODE):return "no_lexical_content"
    if re.fullmatch(r"(?:[A-Za-z0-9]+_){2,}[A-Za-z0-9_]+",g):return "wiki_title"
    return ""

def short_example(example,level=7):
    text=" ".join((example or "").split())
    if not text or REFERENCE.search(text):return ""
    max_chars=125 if level<=3 else 180
    max_words=16 if level<=3 else 24
    if len(text)>max_chars or len(text.split())>max_words:return ""
    return text

def valid_locale(locale,gloss):
    return "ko" if locale=="ko" and HANGUL.search(gloss) else "en"

def candidate_score(gloss,locale,tags,example,old_gloss):
    try: parsed=set(json.loads(tags or "[]"))
    except (TypeError,ValueError):parsed=set()
    real_locale=valid_locale(locale,gloss)
    return (100 if not parsed&RARE else 0)+(35 if real_locale=="ko" else 0)+(12 if len(gloss)<=130 else 0)+(4 if example else 0)+(8 if gloss==old_gloss else 0)

def clean_learning(db):
    before_words=db.execute("SELECT count(*) FROM entries").fetchone()[0]
    before_senses=db.execute("SELECT count(*) FROM definitions").fetchone()[0]
    db.execute("""CREATE TABLE IF NOT EXISTS excluded_learning_definitions(
      word TEXT NOT NULL,pos TEXT NOT NULL,gloss TEXT NOT NULL,locale TEXT NOT NULL,reason TEXT NOT NULL,
      PRIMARY KEY(word,pos,gloss,locale)
    ) WITHOUT ROWID""")
    db.execute("DELETE FROM excluded_learning_definitions")
    # Retain all the original source rows. Editorial additions have explicit provenance.
    editorial=0
    for word,(pos,gloss,example) in CORE.items():
        if db.execute("SELECT 1 FROM entries WHERE word=?",(word,)).fetchone():
            editorial+=db.execute("INSERT OR IGNORE INTO definitions(word,pos,gloss,locale,source,example,tags) VALUES(?,?,?,'ko','EnglishAPK editorial',?,'[]')",(word,pos,gloss,example)).rowcount
    updates=[]
    excluded=[]
    changes=0
    cleaned_examples=0
    no_usable=0
    reasons=collections.Counter()
    # Primary-key order permits one streaming pass; no random million-row sort.
    q="""SELECT d.word,d.pos,d.gloss,d.locale,d.source,d.example,d.tags,
                e.pos,e.gloss,e.locale,e.example,e.quality
         FROM definitions d JOIN entries e ON e.word=d.word ORDER BY d.word"""
    for word,group in itertools.groupby(db.execute(q),key=lambda row:row[0]):
        best=None
        old=None
        for _,pos,raw,locale,source,example,tags,op,og,ol,oe,oq in group:
            old=(op,og,ol,oe,oq)
            why=bad_reason(raw,word)
            if why:
                excluded.append((word,pos,raw,locale,why));reasons[why]+=1;continue
            gloss=raw.strip()
            ex=short_example(example)
            score=candidate_score(gloss,locale,tags,ex,og)
            if best is None or score>best[0]:
                best=(score,pos,gloss,valid_locale(locale,gloss),ex)
        if word in CORE:
            pos,gloss,ex=CORE[word]
            best=(250,pos,gloss,"ko",ex)
        if best is None:
            no_usable+=1
            new=("", "", "", "", 0)
        else:
            score,pos,gloss,locale,ex=best
            new=(pos,gloss,locale,ex,score)
        if old[:4]!=new[:4]:
            changes+=1
            if old[3] and old[3]!=new[3]:cleaned_examples+=1
        if old!=new:updates.append((*new,word))
        if len(updates)>=10000:
            db.executemany("UPDATE entries SET pos=?,gloss=?,locale=?,example=?,quality=? WHERE word=?",updates);updates.clear()
        if len(excluded)>=10000:
            db.executemany("INSERT OR IGNORE INTO excluded_learning_definitions VALUES(?,?,?,?,?)",excluded);excluded.clear()
    db.executemany("UPDATE entries SET pos=?,gloss=?,locale=?,example=?,quality=? WHERE word=?",updates)
    db.executemany("INSERT OR IGNORE INTO excluded_learning_definitions VALUES(?,?,?,?,?)",excluded)
    db.commit()
    words=db.execute("SELECT count(*) FROM entries").fetchone()[0]
    senses=db.execute("SELECT count(*) FROM definitions").fetchone()[0]
    if words!=before_words or senses!=before_senses+editorial:
        raise ValueError("Study cleanup changed source headword or definition count")
    learnable=db.execute("SELECT count(*) FROM entries WHERE gloss<>''").fetchone()[0]
    excluded_count=db.execute("SELECT count(*) FROM excluded_learning_definitions").fetchone()[0]
    if excluded_count!=sum(reasons.values()):raise ValueError("Excluded definition accounting mismatch")
    return dict(words=words,senses=senses,learnable=learnable,study_senses=senses-excluded_count,
                excluded_metadata=excluded_count,reasons=dict(reasons),edited_primary_cards=changes,
                cleaned_examples=cleaned_examples,editorial_added=editorial,no_usable_definitions=no_usable)

def update_school(db,school):
    missing=[]
    for card in school["cards"]:
        w=card["word"]
        row=db.execute("SELECT pos,gloss,locale,example FROM entries WHERE word=? AND gloss<>''",(w,)).fetchone()
        if row is None:
            row=db.execute("SELECT pos,gloss,locale,example FROM entries WHERE word=? COLLATE NOCASE AND gloss<>'' ORDER BY quality DESC LIMIT 1",(w,)).fetchone()
        if row is None:missing.append(w);continue
        pos,gloss,locale,example=row
        card.update(pos=pos,gloss=gloss,locale=locale,example=short_example(example,card["grade"]))
    if missing:raise ValueError("No usable study definitions for school cards: "+repr(missing))
    validate_school(school)

def validate_school(school):
    for card in school["cards"]:
        if bad_reason(card["gloss"],card["word"]):raise ValueError("Invalid study gloss: "+repr(card["word"]))
        if card["example"]!=short_example(card["example"],card["grade"]):raise ValueError("Oversized school example: "+repr(card["word"]))
    to=next((c for c in school["cards"] if c["word"]=="to"),None)
    if to is None or to["gloss"]!=CORE["to"][1] or "위키백과" in to["gloss"]:
        raise ValueError("Regression: invalid 'to' teaching card")

def repack(args):
    src=pathlib.Path(args.parts); out=pathlib.Path(args.output); out.mkdir(parents=True,exist_ok=True)
    m=json.loads((src/"manifest.json").read_text(encoding="utf-8"))
    school=json.loads((src/"school.json").read_text(encoding="utf-8"))
    if m["tag"]!=args.source_tag or m["words"]<1_000_000 or m["school_families"]!=3000:
        raise ValueError("Unverified source snapshot")
    check_school(school,args.source_tag,m)
    with tempfile.TemporaryDirectory(prefix="lex-dedup-") as tmp:
        path=pathlib.Path(tmp)/"dictionary.sqlite"
        whole=hashlib.sha256()
        with path.open("wb") as f:
            for i,p in enumerate(m["parts"]):
                if p["name"]!=f"dictionary-{i:04}.gz": raise ValueError("Invalid part name")
                data=(src/p["name"]).read_bytes()
                if len(data)!=p["compressed"] or hashlib.sha256(data).hexdigest()!=p["sha256"]:
                    raise ValueError("Input part checksum mismatch")
                raw=gzip.decompress(data)
                if len(raw)!=p["bytes"]: raise ValueError("Input part size mismatch")
                whole.update(raw); f.write(raw)
        if whole.hexdigest()!=m["sha256"]: raise ValueError("Input dictionary checksum mismatch")
        db=sqlite3.connect(path)
        for key,sql in [("words","SELECT count(*) FROM entries"),("senses","SELECT count(*) FROM definitions"),("learnable","SELECT count(*) FROM entries WHERE gloss<>''")]:
            if db.execute(sql).fetchone()[0]!=m[key]: raise ValueError("Input count mismatch: "+key)
        if db.execute("PRAGMA quick_check").fetchone()[0]!="ok": raise ValueError("Input SQLite integrity failure")
        stats=clean_learning(db)
        update_school(db,school)
        db.execute("VACUUM")
        if db.execute("PRAGMA quick_check").fetchone()[0]!="ok": raise ValueError("Output SQLite integrity failure")
        db.close()
        parts=[]; whole=hashlib.sha256()
        with path.open("rb") as f:
            for i in range(10000):
                raw=f.read(64*1024*1024)
                if not raw: break
                whole.update(raw)
                name=f"dictionary-{i:04}.gz"
                data=gzip.compress(raw,compresslevel=5,mtime=0)
                (out/name).write_bytes(data)
                parts.append(dict(name=name,bytes=len(raw),compressed=len(data),sha256=hashlib.sha256(data).hexdigest()))
            else: raise ValueError("Too many dictionary parts")
    m.update(tag=args.tag,source_tag=args.source_tag,senses=stats["senses"],learnable=stats["learnable"],missing_gloss=stats["words"]-stats["learnable"],study_senses=stats["study_senses"],study_quality=stats,sha256=whole.hexdigest(),parts=parts)
    school["tag"]=args.tag
    check_school(school,args.tag,m)
    p=pathlib.Path(args.school);p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(school,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    (out/"NOTICE.json").write_text(json.dumps(m["notice"],ensure_ascii=False,indent=2),encoding="utf-8")
    (out/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(stats,ensure_ascii=False),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--source-tag",required=True);p.add_argument("--tag",required=True)
    p.add_argument("--parts",default="lex-source");p.add_argument("--output",default="lex-dist")
    p.add_argument("--school",default="src-tauri/data/school.json")
    repack(p.parse_args())
