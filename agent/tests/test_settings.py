import unittest

from interpreter.settings import parse_settings, settings_from_attributes


class SettingsTests(unittest.TestCase):
    def test_defaults(self) -> None:
        settings = parse_settings({})
        self.assertEqual(settings.transport, "livekit")
        self.assertEqual(settings.stt, "deepgram-nova-3")
        self.assertEqual(settings.tts, "cartesia-sonic-3")
        self.assertEqual(settings.translate, "gemini-flash-lite")

    def test_rejects_unknown(self) -> None:
        settings = parse_settings({"stt": "mystery-model", "transport": "pipecat"})
        self.assertEqual(settings.stt, "deepgram-nova-3")
        self.assertEqual(settings.transport, "pipecat")

    def test_attributes(self) -> None:
        settings = settings_from_attributes(
            {"stt": "whisper-local", "tts": "kokoro-local", "translate": "google"}
        )
        self.assertTrue(settings.stt_is_local)
        self.assertTrue(settings.tts_is_local)
        self.assertEqual(settings.translate, "google")

    def test_inprocess_local_models(self) -> None:
        settings = parse_settings({"stt": "vosk", "tts": "piper"})
        self.assertEqual(settings.stt, "vosk")
        self.assertEqual(settings.tts, "piper")
        self.assertTrue(settings.stt_is_local)
        self.assertTrue(settings.tts_is_local)
        whisper = parse_settings({"stt": "faster-whisper"})
        self.assertEqual(whisper.stt, "faster-whisper")
        self.assertTrue(whisper.stt_is_local)


if __name__ == "__main__":
    unittest.main()
