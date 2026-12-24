from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
worker = (root / "cloudflare/taya-skillpath/worker.js").read_text(encoding="utf-8")
payments = (root / "cloudflare/skillpath-payments-worker.js").read_text(encoding="utf-8")
plans = (root / "plans.html").read_text(encoding="utf-8")
rules = (root / "firestore.rules").read_text(encoding="utf-8")
readme = (root / "README.md").read_text(encoding="utf-8")

checks = [
    ("TAYA Free quota is zero", re.search(r"free\s*:\s*\{\s*tayaDaily\s*:\s*0\s*\}", worker)),
    ("TAYA Pro quota is 30", re.search(r"pro\s*:\s*\{\s*tayaDaily\s*:\s*30\s*\}", worker)),
    ("TAYA Max quota is 100", re.search(r"max\s*:\s*\{\s*tayaDaily\s*:\s*100\s*\}", worker)),
    ("Plans page advertises Pro 30/day", "30 messages/day" in plans),
    ("Plans page advertises Max 100/day", "100 messages/day" in plans),
    ("Plans page discloses shared static content", "currently remain the same across plans" in plans),
    ("README discloses shared static content", "current courses, assessments and static robotics project pages are shared" in readme),
    ("Subscriptions are not client-writable", re.search(r"match\s+/subscriptions/\{uid\}\s*\{[^}]*allow\s+write\s*:\s*if\s+false\s*;", rules, re.S)),
    ("Usage counters are not client-writable", re.search(r"match\s+/usage/\{usageId\}\s*\{[^}]*allow\s+write\s*:\s*if\s+false\s*;", rules, re.S)),
    ("Payment orders are not client-writable", re.search(r"match\s+/paymentOrders/\{orderId\}\s*\{[^}]*allow\s+write\s*:\s*if\s+false\s*;", rules, re.S)),
    ("Chargebacks only suspend the matching payment membership", 'if (String(current.paymentOrderId || "") !== orderId) return false;' in payments),
    ("All chargeback callback paths use guarded suspension", payments.count("applyChargebackSuspension(env") == 4),
]
failed = [name for name, result in checks if not result]
for name, result in checks:
    print(("PASS" if result else "FAIL") + ": " + name)
if failed:
    print(f"\n{len(failed)} plan/security policy check(s) failed.")
    sys.exit(1)
print(f"\nAll {len(checks)} plan/security policy checks passed.")
