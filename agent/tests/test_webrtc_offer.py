import unittest

from pipecat_server import normalize_webrtc_offer


class WebrtcOfferTests(unittest.TestCase):
    def test_maps_camelcase_request_data(self):
        body = {
            "sdp": "v=0",
            "type": "offer",
            "pc_id": None,
            "restart_pc": False,
            "requestData": {"room": "kitchen", "name": "Dad"},
        }
        got = normalize_webrtc_offer(body)
        self.assertEqual(got["request_data"], {"room": "kitchen", "name": "Dad"})
        self.assertNotIn("requestData", got)
        self.assertEqual(got["sdp"], "v=0")
        self.assertEqual(got["type"], "offer")

    def test_keeps_snake_case(self):
        body = {"sdp": "v=0", "type": "offer", "request_data": {"room": "a"}}
        got = normalize_webrtc_offer(body)
        self.assertEqual(got["request_data"], {"room": "a"})
