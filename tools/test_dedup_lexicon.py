import sqlite3
import unittest
from deduplicate_lexicon import deduplicate

class DedupTests(unittest.TestCase):
    def test_same_meaning_merge_and_distinct_meanings_preserve(self):
        c=sqlite3.connect(":memory:")
        c.executescript("""
        CREATE TABLE entries(word TEXT PRIMARY KEY);
        CREATE TABLE definitions(word TEXT,pos TEXT,gloss TEXT,locale TEXT,source TEXT,example TEXT,tags TEXT);
        INSERT INTO entries VALUES('bank'),('Bank'),('run'),('running');
        """)
        rows=[
            ('bank','noun','financial institution','en','enwiktionary','example one','["countable"]'),
            ('bank','noun','financial institution','en','enwiktionary','example two','[]'),
            ('bank','noun','river edge','en','enwiktionary','','[]'),
            ('bank','verb','tilt','en','enwiktionary','','[]'),
            ('bank','noun','은행','ko','kowiktionary','','[]'),
            ('Bank','noun','proper name','en','enwiktionary','','[]'),
            ('run','verb','move quickly','en','enwiktionary','','[]'),
            ('running','noun','activity','en','enwiktionary','','[]'),
        ]
        c.executemany("INSERT INTO definitions VALUES(?,?,?,?,?,?,?)",rows)
        stats=deduplicate(c)
        self.assertEqual(stats["duplicates_removed"],1)
        self.assertEqual(stats["unique_words"],4)
        self.assertEqual(stats["unique_senses"],7)
        self.assertEqual(c.execute("SELECT count(*) FROM definition_variants").fetchone()[0],1)
        self.assertEqual(c.execute("SELECT count(*) FROM definitions WHERE word='bank'").fetchone()[0],4)
        self.assertEqual(deduplicate(c)["duplicates_removed"],0)
        c.close()

if __name__=="__main__":
    unittest.main()
