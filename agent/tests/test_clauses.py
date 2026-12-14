import unittest

from interpreter.clauses import EagerClauseBuffer, usable


class ClauseTests(unittest.TestCase):
    def test_english_sentence_flush(self) -> None:
        buf = EagerClauseBuffer("en")
        self.assertEqual(
            buf.push("I went to the store yesterday."),
            ["I went to the store yesterday."],
        )
        self.assertEqual(buf.flush(), [])

    def test_english_length_cap(self) -> None:
        buf = EagerClauseBuffer("en")
        words = (
            "this is a fairly long stretch of speech without any punctuation at all "
            "and it keeps going until the buffer has to cut it"
        )
        out = buf.push(words)
        self.assertTrue(out)
        self.assertTrue(all(usable(piece) for piece in out))

    def test_chinese_sentence(self) -> None:
        buf = EagerClauseBuffer("zh")
        self.assertEqual(buf.push("我今天想去超市買菜。"), ["我今天想去超市買菜。"])

    def test_filler_ignored(self) -> None:
        buf = EagerClauseBuffer("en")
        self.assertEqual(buf.push("um"), [])
        self.assertEqual(buf.flush(), [])

    def test_end_of_speech_flushes_remainder(self) -> None:
        buf = EagerClauseBuffer("en")
        self.assertEqual(buf.push("see you"), [])
        self.assertEqual(buf.flush(), ["see you"])


if __name__ == "__main__":
    unittest.main()
