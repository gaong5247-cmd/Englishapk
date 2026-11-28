#!/usr/bin/env python3
"""Recreate the embedded school pack from an already published, verified dictionary.
This never substitutes a sample or modifies the released dictionary snapshot.
"""
import argparse, collections, gzip, hashlib, json, pathlib, sqlite3, tempfile
from build_lexicon import fetch, curriculum, PDF, NOTICE, top_n_list
from clean_study_lexicon import short_example, validate_school

def restore(args):
    folder=pathlib.Path(args.parts)
    m=json.loads((folder/"manifest.json").read_text(encoding="utf-8"))
    if m["tag"]!=args.tag or m["school_families"]!=3000:
        raise ValueError("Wrong dictionary snapshot")
    if m["words"]<1000000 or m["senses"]<m["words"] or not m["parts"]:
        raise ValueError("Incomplete dictionary manifest")
    with tempfile.TemporaryDirectory(prefix="school-restore-") as tmp:
        tmp=pathlib.Path(tmp)
        dbpath=tmp/"dictionary.sqlite"
        whole=hashlib.sha256()
        with dbpath.open("wb") as out:
            for i,p in enumerate(m["parts"]):
                if p["name"]!=f"dictionary-{i:04}.gz": raise ValueError("Unexpected part")
                data=(folder/p["name"]).read_bytes()
                if len(data)!=p["compressed"] or hashlib.sha256(data).hexdigest()!=p["sha256"]:
                    raise ValueError("Part checksum mismatch: "+p["name"])
                raw=gzip.decompress(data)
                if len(raw)!=p["bytes"]: raise ValueError("Part size mismatch")
                whole.update(raw)
                out.write(raw)
        if whole.hexdigest()!=m["sha256"]: raise ValueError("Dictionary checksum mismatch")
        db=sqlite3.connect(dbpath)
        if db.execute("PRAGMA quick_check").fetchone()[0]!="ok": raise ValueError("SQLite integrity check failed")
        for key,query in [("words","SELECT COUNT(*) FROM entries"),("senses","SELECT COUNT(*) FROM definitions"),("learnable","SELECT COUNT(*) FROM entries WHERE gloss<>''")]:
            if db.execute(query).fetchone()[0]!=m[key]: raise ValueError("Dictionary count mismatch: "+key)
        pdf=tmp/"curriculum.pdf"
        fetch(PDF,pdf)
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
        validate_school({'cards':school})
        school_path=pathlib.Path(args.school); school_path.parent.mkdir(parents=True,exist_ok=True)
        school_path.write_text(json.dumps(dict(tag=args.tag,families=3000,cards=school,notice=NOTICE),ensure_ascii=False,separators=(",",":")),encoding="utf-8")
        if len(school)!=m["school_cards"]: raise ValueError("School card count differs from published snapshot")
        db.close()
        print(f"Verified {m['words']:,} words, {m['senses']:,} definitions, {len(school):,} school cards",flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--tag",required=True)
    p.add_argument("--parts",default="lex-dist")
    p.add_argument("--school",default="src-tauri/data/school.json")
    restore(p.parse_args())
