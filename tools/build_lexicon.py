#!/usr/bin/env python3
"""Create school curriculum and complete English Wiktionary snapshot packs.
No sample fallback, no arbitrary vocabulary limit. Fail closed on source errors.
"""
import argparse, collections, gzip, hashlib, json, pathlib, re, shutil, sqlite3, unicodedata, urllib.request
import fitz
from wordfreq import top_n_list
from deduplicate_lexicon import deduplicate
from clean_study_lexicon import clean_learning, short_example, validate_school
PDF = "https://www.goe.go.kr/resource/old/BBSMSTR_000000030136/BBS_202307111028067791.pdf"
EN = "https://kaikki.org/dictionary/raw-wiktextract-data.jsonl.gz"
KO = "https://kaikki.org/kowiktionary/raw-wiktextract-data.jsonl.gz"
NOTICE = {
    "curriculum": PDF, "en": EN, "ko": KO,
    "dictionary": "Wiktionary contributors, extracted by Wiktextract / Kaikki; CC BY-SA 4.0 and GFDL as applicable.",
    "copyright": "https://en.wiktionary.org/wiki/Wiktionary:Copyrights",
    "korean_copyright": "https://ko.wiktionary.org/wiki/위키낱말사전:저작권",
    "wiktextract": "https://github.com/tatuylonen/wiktextract",
    "frequency": "wordfreq 3.1.1, https://github.com/rspeer/wordfreq, CC BY-SA 4.0 data; upstream attribution at https://github.com/rspeer/wordfreq/blob/master/README.md"
}
def fetch(url, path):
    if path.exists(): return
    print("Downloading", url, flush=True)
    tmp = path.with_suffix(path.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent":"EnglishAPK dictionary pack builder/1.0 (educational open data)"})
    with urllib.request.urlopen(req, timeout=180) as src, tmp.open("wb") as dst:
        shutil.copyfileobj(src, dst, 1024*1024)
    tmp.replace(path)

def clean(s):
    return unicodedata.normalize("NFKC", s).replace("’", "'").replace("‐", "-").replace("‑", "-").replace("\u00ad", "-").strip()

def curriculum(path):
    groups = []
    doc = fitz.open(path)
    # Printed pages 5–34 (PDF indices 6–35). Three columns have fixed origins.
    for page_index in range(6,36):
        page=doc[page_index]
        w,h = page.rect.width,page.rect.height
        for left,right in [(0.135,0.389),(0.389,0.635),(0.635,0.94)]:
            clip=fitz.Rect(w*left,h*.095,w*right,h*.919)
            rows=[]
            for block in page.get_text("dict", clip=clip)["blocks"]:
                for line in block.get("lines", []):
                    text=clean("".join(span["text"] for span in line["spans"]))
                    if text: rows.append((line["bbox"][1],text))
            pending=""
            for _,line in sorted(rows):
                if re.fullmatch(r"[A-Za-z]",line) or not re.search(r"[A-Za-z]",line):
                    continue
                # Parenthetical derivatives or slash variants may wrap on next line.
                if line.startswith(("(","/")) or pending.count("(")>pending.count(")") or pending.endswith(("/",",")):
                    pending += " " + line
                    continue
                if pending: groups.append(pending)
                pending=line
            if pending: groups.append(pending)
    # Unmarked standalone letters are section-heading glyphs, not vocabulary.
    result=[]
    pattern=r"([A-Za-z][A-Za-z' -]*?)(\*{0,2})"
    for raw in groups:
        raw=re.sub(r"\s+"," ",raw).strip()
        variants=re.findall(r"\(([^()]*)\)",raw)
        main=re.sub(r"\([^()]*\)","",raw).strip()
        parts=[p.strip() for p in main.split("/")]
        matches=[re.fullmatch(pattern,p) for p in parts]
        if not all(matches):
            raise ValueError("Unparsed official entry: "+repr(raw))
        head=matches[0].group(1).strip()
        category=len(matches[0].group(2))
        aliases=[m.group(1).strip() for m in matches[1:]]
        for v in variants:
            aliases.extend(x.strip().strip("*") for x in re.split(r"[,/]",v) if x.strip())
        result.append((head,category,aliases))
    counts=collections.Counter(c for _,c,_ in result)
    if counts != {1:800,2:1200,0:1000} or len({h for h,_,_ in result}) != 3000:
        print("DUPLICATE HEADS", [x for x,n in collections.Counter(h for h,_,_ in result).items() if n>1],flush=True)
        for i, (h,c,a) in enumerate(result):
            if c==0 and (len(h)<=2 or (i>0 and h.casefold()<result[i-1][0].casefold())):
                print("CHECK",i,result[max(0,i-2):i+3],flush=True)
        raise ValueError("Official curriculum extraction failed: "+str(counts)+"; inspect PDF before publishing")
    return result

def build(args):
    cache=pathlib.Path(args.cache); cache.mkdir(parents=True,exist_ok=True)
    out=pathlib.Path(args.output); out.mkdir(parents=True,exist_ok=True)
    pdf=cache/"curriculum.pdf"; fetch(PDF,pdf)
    families=curriculum(pdf)
    ranks={w:i for i,w in enumerate(top_n_list("en",1_000_000),1)}
    def rank(w): return ranks.get(w.lower(),2_000_000)
    # 800 foundational + 200, 250, 250, 500 shared group; 500+500 advanced.
    # Counts refer to families; explicitly listed variants are included too.
    grade={}
    for category,plan in [(1,[(1,800)]),(2,[(1,200),(2,250),(3,250),(4,500)]),(0,[(5,500),(6,500)])]:
        pool=sorted((x for x in families if x[1]==category),key=lambda x:(rank(x[0]),x[0]))
        k=0
        for level,n in plan:
            for head,_,aliases in pool[k:k+n]:
                for word in [head,*aliases]:
                    if word not in grade or level<grade[word][0]: grade[word]=(level,head)
            k+=n
        assert k==len(pool)
    dbpath=out/"dictionary.sqlite"
    dbpath.unlink(missing_ok=True)
    db=sqlite3.connect(dbpath)
    db.executescript("""
    PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA temp_store=FILE;
    CREATE TABLE entries(word TEXT PRIMARY KEY, rank INTEGER NOT NULL, pos TEXT NOT NULL DEFAULT '', gloss TEXT NOT NULL DEFAULT '', locale TEXT NOT NULL DEFAULT '', example TEXT NOT NULL DEFAULT '', quality INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE definitions(word TEXT NOT NULL,pos TEXT NOT NULL,gloss TEXT NOT NULL,locale TEXT NOT NULL,source TEXT NOT NULL,example TEXT NOT NULL,tags TEXT NOT NULL, PRIMARY KEY(word,pos,gloss,locale,source,tags)) WITHOUT ROWID;
    CREATE TABLE source_anomalies(locale TEXT NOT NULL,line INTEGER NOT NULL,reason TEXT NOT NULL,raw_json TEXT NOT NULL,PRIMARY KEY(locale,line));
    """)
    records=collections.Counter(); definitions=collections.Counter(); input_hash={}
    anomalies=collections.Counter(); english_rows=collections.Counter(); source_lines=collections.Counter()
    for locale,url in [("en",EN),("ko",KO)]:
        p=cache/(locale+".jsonl.gz"); fetch(url,p)
        with p.open("rb") as f: input_hash[locale]=hashlib.file_digest(f,"sha256").hexdigest()
        with gzip.open(p,"rt",encoding="utf-8") as f:
            for i,line in enumerate(f,1):
                row=json.loads(line)
                source_lines[locale]+=1
                if row.get("lang_code")!="en": continue
                english_rows[locale]+=1
                word=row.get("word")
                if not isinstance(word,str) or not word.strip():
                    # Preserve malformed/non-lexical English records for audit;
                    # do not turn missing headwords into fictitious vocabulary.
                    db.execute("INSERT INTO source_anomalies VALUES(?,?,?,?)",(locale,i,"missing_headword",line.rstrip("\n")))
                    anomalies[locale]+=1
                    print(f"Source anomaly: {locale}:{i}: missing headword; fields={sorted(row.keys())}; retained for audit",flush=True)
                    continue
                records[locale]+=1
                pos=row.get("pos","unknown")
                db.execute("INSERT OR IGNORE INTO entries(word,rank) VALUES(?,?)",(word,rank(word)))
                for s in row.get("senses",[]):
                    gloss=" / ".join(x for x in (s.get("glosses") or s.get("raw_glosses") or []) if isinstance(x,str) and x.strip())
                    if not gloss: continue
                    example=next((x["text"] for x in s.get("examples",[]) if isinstance(x,dict) and isinstance(x.get("text"),str)),"")
                    tags=s.get("tags",[])
                    db.execute("INSERT OR IGNORE INTO definitions VALUES(?,?,?,?,?,?,?)",(word,pos,gloss,locale,locale+"wiktionary / Kaikki",example,json.dumps(tags,ensure_ascii=False,sort_keys=True)))
                    definitions[locale]+=1
                    rare=bool(set(tags)&{"archaic","obsolete","rare","dated","historical","nonstandard","misspelling","form-of","alternative-of"})
                    quality=(40 if locale=="ko" else 20)+(0 if rare else 100)+(2 if example else 0)
                    db.execute("UPDATE entries SET pos=?,gloss=?,locale=?,example=?,quality=? WHERE word=? AND quality<?",(pos,gloss,locale,example,quality,word,quality))
                if records[locale]%10000==0: db.commit()
                if records[locale]%100000==0: print(locale,records[locale],flush=True)
        db.commit()
        if english_rows[locale]!=records[locale]+anomalies[locale] or not records[locale]:
            raise ValueError(f"Source accounting failed: {locale}")
        print(f"{locale}: {source_lines[locale]} source lines, {records[locale]} English headword records, {anomalies[locale]} retained anomalies",flush=True)
        if not args.keep_cache: p.unlink()
    db.executescript("CREATE INDEX entries_rank ON entries(rank,word); CREATE INDEX entries_word_ci ON entries(word COLLATE NOCASE);")
    dedup_stats=deduplicate(db)
    study_quality=clean_learning(db)
    school=[]
    missing=[]
    for w,(level,family) in sorted(grade.items(),key=lambda x:(x[1][0],rank(x[0]),x[0])):
        row=db.execute("SELECT word,pos,gloss,locale,example FROM entries WHERE word=? AND gloss<>''",(w,)).fetchone()
        if row is None:
            row=db.execute("SELECT word,pos,gloss,locale,example FROM entries WHERE word=? COLLATE NOCASE AND gloss<>'' ORDER BY quality DESC LIMIT 1",(w,)).fetchone()
        if row is None: missing.append(w); continue
        _,pos,gloss,locale,example=row
        school.append(dict(word=w,grade=level,family=family,pos=pos,gloss=gloss,locale=locale,example=short_example(example,level),rank=rank(w)))
    if missing: raise ValueError("No sourced definition for curriculum words: "+repr(missing))
    validate_school({"cards":school})
    school_path=pathlib.Path(args.school); school_path.parent.mkdir(parents=True,exist_ok=True)
    school_path.write_text(json.dumps(dict(tag=args.tag,families=3000,cards=school,notice=NOTICE),ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    total=db.execute("SELECT count(*) FROM entries").fetchone()[0]
    learnable=db.execute("SELECT count(*) FROM entries WHERE gloss<>''").fetchone()[0]
    senses=db.execute("SELECT count(*) FROM definitions").fetchone()[0]
    if total<1_000_000 or senses<total: raise ValueError("Incomplete dictionary: "+str((total,senses)))
    check=db.execute("PRAGMA quick_check").fetchone()[0]
    if check!="ok": raise ValueError(check)
    db.close()
    parts=[]
    whole=hashlib.sha256()
    with dbpath.open("rb") as f:
        for i in range(10000):
            data=f.read(64*1024*1024)
            if not data: break
            whole.update(data)
            name=f"dictionary-{i:04}.gz"
            compressed=gzip.compress(data,compresslevel=5,mtime=0)
            (out/name).write_bytes(compressed)
            parts.append(dict(name=name,bytes=len(data),compressed=len(compressed),sha256=hashlib.sha256(compressed).hexdigest()))
        else: raise ValueError("Pack exceeded maximum part count")
    manifest=dict(tag=args.tag,words=total,learnable=learnable,senses=senses,missing_gloss=total-learnable,school_families=3000,school_cards=len(school),deduplication=dedup_stats,study_quality=study_quality,study_senses=study_quality['study_senses'],records=dict(records),source_lines=dict(source_lines),english_rows=dict(english_rows),source_anomalies=dict(anomalies),input_sha256=input_hash,sha256=whole.hexdigest(),parts=parts,notice=NOTICE)
    (out/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
    (out/"NOTICE.json").write_text(json.dumps(NOTICE,ensure_ascii=False,indent=2),encoding="utf-8")
    dbpath.unlink()
    print(json.dumps({k:v for k,v in manifest.items() if k!="parts"},ensure_ascii=False),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--tag",required=True);p.add_argument("--cache",default=".lex-cache");p.add_argument("--output",default="lex-dist")
    p.add_argument("--school",default="src-tauri/data/school.json");p.add_argument("--keep-cache",action="store_true")
    build(p.parse_args())
