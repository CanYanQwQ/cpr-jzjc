"""Generate browser fixtures using the real plugin and the deterministic RPC host."""
import argparse
import copy
import json
import time
from pathlib import Path

from protocol_smoke import BINARY, ROOT, Host, model_events


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--binary", type=Path, default=BINARY)
    parser.add_argument("--output", type=Path, default=ROOT / ".cache/ui-fixture.json")
    args = parser.parse_args()
    host = Host(binary=args.binary)
    try:
        initial = host.request("api/bootstrap")
        display_config = copy.deepcopy(initial["config"])
        display_config["keyId"] = "key-test"
        display_config["normalGroupId"] = "group-test"
        display_config["schedule"].update(enabled=True, kind="interval", intervalMinutes=30)
        display_config["cycle"] = {
            "enabled": False, "initialDelayMinutes": 30, "normalIntervalMinutes": 30,
            "degradedIntervalMinutes": 2880, "scope": "all", "accountIds": [],
            "fallbackGroupId": "", "degradedGroupId": "", "accountGroups": {},
        }
        sample_config = copy.deepcopy(display_config)
        sample_config.update(detectionMethod="fingerprint",fingerprintNormalTests=1,fingerprintRecoveryTests=1,
                             lowConfidencePercent=0, degradedPercent=0, retryDelaySeconds=0, challengesPerRound=3,
                             aliases={sample_config['requestModel']: 'gpt-5.6-luna'})
        sample_config["schedule"]["enabled"] = False
        host.request("api/config", {"config": sample_config, "revision": initial["configRevision"]})
        job = host.request("api/submit", {"accountIds": ["acct-test"], "requestId": "ui-fixture"})["submitted"][0]
        host.tick(4)  # three challenges per round
        bootstrap = host.request("api/bootstrap")
        bootstrap["config"] = display_config
        bootstrap["nextDue"] = int(time.time() * 1000) + 29 * 60 * 1000
        bootstrap["groups"].extend([
            {"id": "group-fallback", "name": "未配置账号兜底组"},
            {"id": "group-normal-a", "name": "正常目标A"},
            {"id": "group-normal-b", "name": "正常目标B"},
        ])
        accounts = []
        for i in range(43):
            accounts.append({
                "id": "acct-test" if i == 1 else f"acct-{i}",
                "name": f"测试账户 {i}",
                "email": "user@example.com" if i == 1 else f"account-{i}@example.com",
                "provider": "openai", "supported": True,
                "addedAt": int(time.time() * 1000) - i * 3600000,
                "enabled": i % 7 != 0,
                "status": "error" if i % 10 == 0 else "quota_exhausted" if i % 11 == 0 else "quota_paused" if i % 17 == 0 else "rate_limited" if i % 13 == 0 else "normal",
                "planType": ["free", "plus", "pro", "team"][i % 4],
                "groups": [{"id": f"group-{i % 3}", "name": ["默认组", "业务组", "备用组"][i % 3]}],
            })
        fingerprint_report=host.request("api/report?id=" + job)
        diagnostic_reports={}
        original=host.callback
        for method,output in [
            ("candy",'{"answer":21,"reason":"按形状和口味的最坏情况保证互补配对。"}'),
            ("pelican",'<html><style>@keyframes walk{to{transform:translateX(32px)}}svg{animation:walk 2s infinite alternate}</style><svg viewBox="0 0 160 90"><text x="20" y="50">鹈鹕骑自行车</text></svg></html>'),
        ]:
            def callback(name,params,body,text=output):
                if name=="host.model.stream_read":
                    return model_events({"type":"response.completed","response":{"status":"completed","output":[
                        {"type":"message","content":[{"type":"output_text","text":text}]}]}},end=True)
                return original(name,params,body)
            host.callback=callback
            diagnostic=host.request("api/submit",{"accountIds":["acct-test"],"requestId":"ui-"+method,"method":method})["submitted"][0]
            host.tick(4)
            diagnostic_reports[method]=host.request("api/report?id="+diagnostic)
        fixture = {"bootstrap": bootstrap, "accounts": accounts, "report": fingerprint_report,
                   "diagnosticReports":diagnostic_reports,
                   "cycle": {"enabled": False, "firstEnabledAt": None, "error": None, "accounts": []}}
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(fixture, ensure_ascii=False, indent=2), encoding="utf-8")
        print(args.output)
    finally:
        host.close()


if __name__ == "__main__":
    main()
