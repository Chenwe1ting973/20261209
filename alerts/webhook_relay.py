#!/usr/bin/env python3
"""
Lightweight Zero-Dependency Webhook Relay for TradingView Master Consensus Alerts.
Receives structured JSON from tradingview/master_consensus_indicator.pine alert()
and forwards formatted notifications to Feishu (飞书), Telegram, and/or WeCom (企业微信).

Usage:
  1. Copy alerts/relay_config.example.json -> alerts/relay_config.json and fill in channels.
  2. Test formatting locally without sending:
       python alerts/webhook_relay.py --test
  3. Start relay server:
       python alerts/webhook_relay.py --config alerts/relay_config.json
"""

import argparse
import base64
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SCHOOL_LABELS = {
    "turtle_donchian": "海龟唐奇安 V2",
    "minervini_vcp": "米勒维尼VCP V2",
    "sperandeo_123_2b": "维克托BOS/2B V2",
    "bollinger_stat": "布林回踩/背离 V2",
    "coulling_vpa": "威科夫VPA V2",
    "box_trendline_stall": "趋势线/箱体/放量滞涨",
    "connors_rsi2": "康纳斯RSI(2)回调",
    "vwap_supertrend_adx": "滚动VWAP/Supertrend/ADX",
}


def format_message(data: dict) -> tuple[str, str]:
    event = str(data.get("event", "")).upper()
    if event in ("LIVE_HV_STALLING", "LIVE_BREAKDOWN"):
        symbol = data.get("symbol") or data.get("ticker") or "UNKNOWN"
        tf = data.get("timeframe", "-")
        price = data.get("price", "-")
        ev_cn = "⚠️ 盘中实时放量滞涨预警" if event == "LIVE_HV_STALLING" else "🚨 盘中实时箱体/趋势线破位预警"
        title = f"{ev_cn} [{symbol} | {tf}]"
        body = f"标的：{symbol} ({tf})\n实时价格：{price}\n事件：{ev_cn}\n提示：属于盘中实时预警，请结合盘口与仓位风控及时检查止损/止盈。"
        return title, body

    direction = str(data.get("direction", "UNKNOWN")).upper()
    is_buy = direction == "BUY"
    emoji = "🟢" if is_buy else "🔴"
    act_cn = "共识看多 (正股做多 / Call)" if is_buy else "共识看空 (做空 / Put)"

    symbol = data.get("symbol") or data.get("ticker") or "UNKNOWN"
    tf = data.get("timeframe", "-")
    price = data.get("price", "-")
    votes = data.get("votes", "-")
    active = data.get("active_schools", 5)
    w_votes = data.get("weighted_votes", "-")
    net_score = data.get("net_score", "-")
    stop_loss = data.get("stop_loss", "-")
    stop_pct = data.get("stop_distance_pct", "-")
    trig_time = data.get("trigger_time_utc", "-")

    raw_schools = data.get("agreeing_schools", [])
    if isinstance(raw_schools, list):
        schools_cn = "、".join(SCHOOL_LABELS.get(s, str(s)) for s in raw_schools) or "无"
    else:
        schools_cn = str(raw_schools)

    title = f"{emoji} [{symbol} | {tf}] {act_cn}"
    body = (
        f"标的：{symbol}（周期：{tf}）\n"
        f"方向：{act_cn}\n"
        f"收盘确认价：{price}\n"
        f"共识票数：{votes}/{active}（加权 {w_votes} | 综合分 {net_score}）\n"
        f"赞成流派：{schools_cn}\n"
        f"参考止损位：{stop_loss}（距离 {stop_pct}%）\n"
        f"确认时间(UTC)：{trig_time}"
    )
    return title, body


def http_post_json(url: str, payload: dict, timeout: int = 10) -> tuple[int, str]:
    body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body_bytes,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", errors="replace")
    except Exception as e:
        return 0, str(e)


def send_feishu(cfg: dict, title: str, body: str) -> tuple[int, str]:
    url = cfg.get("webhook_url", "").strip()
    if not url:
        return 0, "feishu webhook_url empty"
    payload = {
        "msg_type": "text",
        "content": {"text": f"{title}\n\n{body}"},
    }
    sign_secret = cfg.get("sign_secret", "").strip()
    if sign_secret:
        ts = str(int(time.time()))
        string_to_sign = f"{ts}\n{sign_secret}".encode("utf-8")
        digest = hmac.new(string_to_sign, digestmod=hashlib.sha256).digest()
        payload["timestamp"] = ts
        payload["sign"] = base64.b64encode(digest).decode("utf-8")
    return http_post_json(url, payload)


def send_telegram(cfg: dict, title: str, body: str) -> tuple[int, str]:
    token = cfg.get("bot_token", "").strip()
    chat_id = str(cfg.get("chat_id", "")).strip()
    if not token or not chat_id:
        return 0, "telegram bot_token or chat_id empty"
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": f"{title}\n\n{body}",
        "disable_web_page_preview": True,
    }
    return http_post_json(url, payload)


def send_wecom(cfg: dict, title: str, body: str) -> tuple[int, str]:
    url = cfg.get("webhook_url", "").strip()
    if not url:
        return 0, "wecom webhook_url empty"
    payload = {
        "msgtype": "markdown",
        "markdown": {"content": f"### {title}\n{body}"},
    }
    return http_post_json(url, payload)


def dispatch_all(config: dict, data: dict) -> dict:
    title, body = format_message(data)
    channels = config.get("channels", {})
    results = {}
    if channels.get("feishu", {}).get("enabled"):
        results["feishu"] = send_feishu(channels["feishu"], title, body)
    if channels.get("telegram", {}).get("enabled"):
        results["telegram"] = send_telegram(channels["telegram"], title, body)
    if channels.get("wecom", {}).get("enabled"):
        results["wecom"] = send_wecom(channels["wecom"], title, body)
    return {"title": title, "body": body, "dispatched": results}


def make_handler(config: dict):
    expected_path = config.get("webhook_path", "/webhook/tradingview")
    expected_secret = config.get("shared_secret", "")

    class WebhookHandler(BaseHTTPRequestHandler):
        def _send_json(self, code: int, obj: dict):
            raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            if self.path == "/health":
                self._send_json(200, {"status": "ok", "service": "master_consensus_relay"})
            else:
                self._send_json(404, {"error": "not found"})

        def do_POST(self):
            if self.path != expected_path:
                self._send_json(404, {"error": "invalid path"})
                return
            length = int(self.headers.get("Content-Length", "0"))
            raw_body = self.rfile.read(length).decode("utf-8", errors="replace")
            try:
                data = json.loads(raw_body)
            except json.JSONDecodeError as exc:
                self._send_json(400, {"error": f"invalid json: {exc}"})
                return

            if expected_secret:
                got_secret = str(data.get("secret", ""))
                if not hmac.compare_digest(got_secret, expected_secret):
                    self._send_json(403, {"error": "invalid secret"})
                    return

            res = dispatch_all(config, data)
            print(f"[ALERT RECEIVED] {res['title']} -> channels={list(res['dispatched'].keys())}", flush=True)
            self._send_json(200, {"status": "forwarded", "channels": {k: v[0] for k, v in res["dispatched"].items()}})

        def log_message(self, fmt, *args):
            print(f"[HTTP] {self.address_string()} - {fmt % args}", flush=True)

    return WebhookHandler


def main():
    parser = argparse.ArgumentParser(description="TradingView Master Consensus Webhook Relay")
    parser.add_argument("--config", default=os.path.join(os.path.dirname(__file__), "relay_config.json"), help="Path to relay config JSON")
    parser.add_argument("--test", action="store_true", help="Run offline formatting self-test with sample alert JSON")
    args = parser.parse_args()

    if args.test:
        schema_path = os.path.join(os.path.dirname(__file__), "consensus_alert_schema.json")
        with open(schema_path, "r", encoding="utf-8") as f:
            schema = json.load(f)
        for name, sample in schema["examples"].items():
            title, body = format_message(sample)
            print(f"=== SELF-TEST ({name}) ===")
            print(title)
            print(body)
            print()
        print("Self-test passed cleanly.")
        return

    if not os.path.exists(args.config):
        print(f"Config not found: {args.config}", file=sys.stderr)
        print("Copy alerts/relay_config.example.json -> alerts/relay_config.json first.", file=sys.stderr)
        sys.exit(1)

    with open(args.config, "r", encoding="utf-8") as f:
        config = json.load(f)

    host = config.get("listen_host", "0.0.0.0")
    port = int(config.get("listen_port", 8787))
    server = ThreadingHTTPServer((host, port), make_handler(config))
    print(f"Listening on http://{host}:{port}{config.get('webhook_path', '/webhook/tradingview')} ...", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("Shutting down relay server.")
        server.server_close()


if __name__ == "__main__":
    main()
