from pathlib import Path
import sys,time
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from main import PayrollInput,calculate
p=PayrollInput(base="50000",allowance="6000",deduction="2000",overtime_rate="400",overtime_hours="3.20",working_days=22,unpaid_days=2)
n=10000
t=time.perf_counter()
for _ in range(n):r=calculate(p)
ms=(time.perf_counter()-t)*1000
print(f"{n} deterministic synthetic payroll calculations: {ms:.2f} ms total ({ms/n:.4f} ms per calculation).")
print(f"Example result: {r.model_dump_json()}")
print("In-process computation only; excludes HTTP, database, queue and network overhead.")
