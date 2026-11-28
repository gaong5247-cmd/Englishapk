import sqlite3
import unittest
from clean_study_lexicon import bad_reason,short_example,clean_learning,update_school,CORE

class QualityTests(unittest.TestCase):
    def test_reported_card(self):
        self.assertTrue(bad_reason(", 위키백과 영문판 Battle_of_New_Orleans","to"))
        self.assertFalse(bad_reason("~로 / ~에게 / ~까지","to"))
        self.assertFalse(bad_reason("위키백과","Wikipedia"))
        self.assertTrue(bad_reason("https://example.com"))
        self.assertEqual(short_example("A long example. "*100,1),"")
        self.assertEqual(short_example("I go to school.",1),"I go to school.")
    def test_cleanup_preserves_raw_and_headwords(self):
        c=sqlite3.connect(":memory:")
        c.executescript("""
          CREATE TABLE entries(word TEXT PRIMARY KEY,rank INTEGER,pos TEXT,gloss TEXT,locale TEXT,example TEXT,quality INTEGER);
          CREATE TABLE definitions(word TEXT,pos TEXT,gloss TEXT,locale TEXT,source TEXT,example TEXT,tags TEXT,PRIMARY KEY(word,pos,gloss,locale)) WITHOUT ROWID;
          INSERT INTO entries VALUES ('to',1,'prep',', 위키백과 영문판 Battle_of_New_Orleans','ko','old',142),
           ('bank',2,'noun','은행','ko','',140),('onlyref',3,'noun','출처: example','ko','',140);
        """)
        c.executemany("INSERT INTO definitions VALUES(?,?,?,?,?,?,?)",[
            ("to","prep",", 위키백과 영문판 Battle_of_New_Orleans","ko","raw","very long "*100,"[]"),
            ("to","prep","toward a destination","en","raw","Go to school.","[]"),
            ("bank","noun","은행","ko","raw","","[]"),
            ("bank","noun","강둑","ko","raw","","[]"),
            ("onlyref","noun","출처: example","ko","raw","","[]"),
        ])
        stats=clean_learning(c)
        self.assertEqual(stats["words"],3)
        self.assertEqual(stats["excluded_metadata"],2)
        self.assertEqual(stats["learnable"],2)
        self.assertEqual(c.execute("SELECT gloss FROM entries WHERE word='to'").fetchone()[0],CORE["to"][1])
        self.assertEqual(c.execute("SELECT count(*) FROM definitions WHERE word='bank'").fetchone()[0],2)
        self.assertEqual(c.execute("SELECT count(*) FROM definitions WHERE source='raw'").fetchone()[0],5)
        school={"cards":[{"word":"to","grade":1,"gloss":"bad","example":""}]}
        update_school(c,school)
        self.assertEqual(school["cards"][0]["gloss"],CORE["to"][1])
        self.assertEqual(school["cards"][0]["example"],CORE["to"][2])
        self.assertEqual(clean_learning(c)["words"],3)
        c.close()
if __name__=="__main__":unittest.main()
