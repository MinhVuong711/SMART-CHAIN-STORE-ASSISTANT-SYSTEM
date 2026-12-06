import local_adapter_server as server
cases=[
    '{"answer":"ok","claims":[]}',
    '```json\n{"answer":"ok","claims":[]}\n```',
    'prose before {"answer":"ok {x}","claims":[]} prose after',
    '{"answer":"first","claims":[]} {"answer":"second","claims":[]}'
]
for value in cases: assert server.parse_json(value)["answer"] in ("ok","ok {x}","first")
try: server.parse_json('{"answer":"broken"')
except ValueError as exc: assert str(exc)=="INVALID_MODEL_JSON"
else: raise AssertionError("malformed JSON accepted")
safe={"metrics":{"revenue":100}}; contract={"claimableMetrics":["revenue"]}
assert server.sanitize({"answer":"ok","claims":[{"type":"numeric","metric":"revenue","value":100}]},safe,contract)["claims"]
for bad in ({"answer":"x","claims":[{"metric":"secret","value":1}]},{"answer":"x","claims":[{"metric":"revenue","value":999}]}):
    try: server.sanitize(bad,safe,contract)
    except RuntimeError: pass
    else: raise AssertionError("unsafe claim accepted")
print("local adapter JSON tests passed")
