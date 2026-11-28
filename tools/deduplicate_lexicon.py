#!/usr/bin/env python3
"""Deduplicate identical definitions without removing distinct words or meanings."""
import argparse
import gzip
import hashlib
import json
import pathlib
import sqlite3
import tempfile

def deduplicate(db):
    """One meaning per exact spelling, part of speech, gloss, language.
    Preserve the sources, examples and usage-tag variants for merged rows."""
    before=db.execute("SELECT count(*) FROM definitions").fetchone()[0]
    words=db.execute("SELECT count(*) FROM entries").fetchone()[0]
    expected=db.execute("SELECT count(*) FROM (SELECT word,pos,gloss,locale FROM definitions GROUP BY word,pos,gloss,locale)").fetchone()[0]
    db.executescript("""
    CREATE TABLE IF NOT EXISTS definition_variants(
      word TEXT NOT NULL,pos TEXT NOT NULL,gloss TEXT NOT NULL,locale TEXT NOT NULL,
      details TEXT NOT NULL,PRIMARY KEY(word,pos,gloss,locale)
    ) WITHOUT ROWID;
    INSERT OR IGNORE INTO definition_variants
      SELECT word,pos,gloss,locale,
             json_group_array(json_object('source',source,'example',example,'tags',json(tags)))
      FROM definitions GROUP BY word,pos,gloss,locale HAVING count(*)>1;
    CREATE TABLE definitions_unique(
      word TEXT NOT NULL,pos TEXT NOT NULL,gloss TEXT NOT NULL,locale TEXT NOT NULL,
      source TEXT NOT NULL,example TEXT NOT NULL,tags TEXT NOT NULL,
      PRIMARY KEY(word,pos,gloss,locale)
    ) WITHOUT ROWID;
    INSERT INTO definitions_unique
      SELECT word,pos,gloss,locale,group_concat(DISTINCT source),
             coalesce(min(nullif(example,'')),''),min(tags)
      FROM definitions GROUP BY word,pos,gloss,locale;
    """)
    after=db.execute("SELECT count(*) FROM definitions_unique").fetchone()[0]
    if after!=expected or db.execute("SELECT count(*) FROM entries").fetchone()[0]!=words:
        raise ValueError("Deduplication accounting failure")
    missing=db.execute("""
      SELECT 1 FROM definitions d WHERE NOT EXISTS(
        SELECT 1 FROM definitions_unique u WHERE u.word=d.word AND u.pos=d.pos
        AND u.gloss=d.gloss AND u.locale=d.locale
      ) LIMIT 1
    """).fetchone()
    if missing: raise ValueError("Distinct meaning lost")
    db.executescript("""
      DROP TABLE definitions;
      ALTER TABLE definitions_unique RENAME TO definitions;
    """)
    db.commit()
    return {"original_senses":before,"unique_senses":after,"duplicates_removed":before-after,
            "unique_words":words,"policy":"exact word, part of speech, gloss and language; case and distinct meanings preserved"}

def check_school(school,tag,m):
    cards=school["cards"]
    keys={c["word"] for c in cards}
    if school["tag"]!=tag or school["families"]!=3000 or len(cards)!=m["school_cards"] or len(keys)!=len(cards):
        raise ValueError("School bundle mismatch or duplicate word")
    if any(not c["word"].strip() or not c["gloss"].strip() or not 1<=c["grade"]<=6 for c in cards):
        raise ValueError("Invalid school card")
    if {c["grade"] for c in cards}!={1,2,3,4,5,6}:
        raise ValueError("Incomplete grade coverage")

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
        stats=deduplicate(db)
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
    m.update(tag=args.tag,source_tag=args.source_tag,senses=stats["unique_senses"],deduplication=stats,sha256=whole.hexdigest(),parts=parts)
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
