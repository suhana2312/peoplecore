"""Deterministic evaluation: no real model calls, no provider cost."""
from pathlib import Path
import sys,json,time,os
os.environ["AI_PROVIDER"]="fixture"
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from main import app,KEY,Answer
from fastapi.testclient import TestClient
client=TestClient(app);data=json.loads(Path(__file__).with_name("golden-v1.json").read_text())
passed=0;total_latency=0
for case in data:
    t=time.perf_counter()
    r=client.post("/v1/answer",headers={"X-Service-Key":KEY},json={k:case[k] for k in ("question","evidence")})
    lag=(time.perf_counter()-t)*1000;total_latency+=lag
    a=Answer.model_validate(r.json()) if r.status_code==200 else None
    ok=bool(a and a.sources==case["expectedSources"] and case["contains"] in a.answer and a.token_usage==0)
    if ok:passed+=1
    print(f'{case["id"]}: {"PASS" if ok else "FAIL"} ({lag:.2f} ms)')
print(f"Fixture quality gate {passed}/{len(data)}; average latency {total_latency/len(data):.2f} ms; live model cost: none")
if passed<len(data):sys.exit(1)
