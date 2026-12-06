"""Regression test: decode generated token IDs through tokenizer, including Vietnamese."""
import local_adapter_server as server
class Tokenizer:
    def decode(self, ids, skip_special_tokens=True):
        assert ids == [1, 2]
        return '{"answer":"Doanh thu tháng này tăng","claims":[]}'
server.TOKENIZER=Tokenizer()
assert "tháng" in server.decode_generated_tokens([[9, 1, 2]], 1)
print("local adapter unicode decode test passed")
