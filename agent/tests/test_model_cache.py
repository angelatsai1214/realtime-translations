import unittest

from interpreter.model_cache import piper_voice_id, whisper_language


class ModelCacheTests(unittest.TestCase):
    def test_piper_voices(self) -> None:
        self.assertEqual(piper_voice_id("en"), "en_US-lessac-medium")
        self.assertEqual(piper_voice_id("zh"), "zh_CN-huayan-medium")
        self.assertEqual(piper_voice_id("xx"), "en_US-lessac-medium")

    def test_whisper_language(self) -> None:
        self.assertEqual(whisper_language("zh"), "zh")
        self.assertEqual(whisper_language("en"), "en")


if __name__ == "__main__":
    unittest.main()
