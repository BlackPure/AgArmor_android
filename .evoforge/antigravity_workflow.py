"""Continuous EvoForge autonomous evolution workflow for AgArmor-Android (via Antigravity run_workflow).

Safety guarantees:
  - NEVER runs `pm install` or touches the live installed com.agy app.
  - Checks `.evoforge/STOP` before every round so Maker can halt cleanly at any time.
  - Resilient to transient LLM generation hiccups: retries agent calls cleanly and falls back to `flash` if needed.
  - Verifies every round with the immutable `tools/agarmor_harness.py check` (web bundles + javac + D8 + apksigner verify).
  - Runs an independent Blind Evaluator with zero access to the Engineer's reasoning.
  - On PASS: commits to Git, archives milestone APK under `dist/evolution/milestones/` (rotating to keep newest 5), updates STATE/PRD/CHANGELOG/results.tsv.
  - On FAIL/REJECT: reverts cleanly with `git reset --hard HEAD` and logs negative memory.
"""
import datetime
import json
import os
import pathlib
import re
import shutil
import subprocess
import urllib.request

WORKSPACE = pathlib.Path("/storage/emulated/0/AIProjects/AgArmor-Android")
EVO_DIR = WORKSPACE / ".evoforge"
STOP_FILE = EVO_DIR / "STOP"
STATE_FILE = EVO_DIR / "STATE.json"
PRD_FILE = EVO_DIR / "prd.json"
SPEC_FILE = EVO_DIR / "current_spec.md"
CHANGELOG_FILE = EVO_DIR / "CHANGELOG.md"
RESULTS_FILE = EVO_DIR / "results.tsv"
HARNESS = WORKSPACE / "tools" / "agarmor_harness.py"
MILESTONE_DIR = WORKSPACE / "dist" / "evolution" / "milestones"
LATEST_APK = WORKSPACE / "dist" / "evolution" / "AgArmor-evo-latest.apk"

GIT_ENV = dict(os.environ, GIT_CONFIG_NOSYSTEM="1")


def git_run(*cmd_args: str, check: bool = True) -> str:
    res = subprocess.run(
        ["git", *cmd_args],
        cwd=str(WORKSPACE),
        env=GIT_ENV,
        capture_output=True,
        text=True,
    )
    if check and res.returncode != 0:
        raise RuntimeError(f"git {' '.join(cmd_args)} failed: {res.stderr.strip()}")
    return (res.stdout or "").strip()


def read_json(path: pathlib.Path, default: dict) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def write_json(path: pathlib.Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def notify_gateway(title: str, message: str, channel: str = "agy_tasks") -> None:
    try:
        payload = json.dumps({
            "command": "notify",
            "payload": {
                "action": "post",
                "tag": "evoforge_agarmor",
                "id": 31337,
                "title": title,
                "message": message,
                "channel": channel,
                "ongoing": False,
                "only_alert_once": True,
            },
        }).encode("utf-8")
        req = urllib.request.Request(
            "http://127.0.0.1:45160/gateway",
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=3):
            pass
    except Exception:
        pass


def run_harness_check() -> tuple[bool, float | None, str]:
    res = subprocess.run(
        ["python3", str(HARNESS), "check"],
        cwd=str(WORKSPACE),
        capture_output=True,
        text=True,
        timeout=240,
    )
    out = (res.stdout or "") + "\n" + (res.stderr or "")
    m = re.search(r"METRIC=([-+]?\d+(?:\.\d+)?)", out)
    metric = float(m.group(1)) if m else None
    return res.returncode == 0, metric, out[-4000:]


def rotate_milestones(keep: int = 5) -> None:
    if not MILESTONE_DIR.is_dir():
        return
    apks = sorted(MILESTONE_DIR.glob("*.apk"), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in apks[keep:]:
        try:
            old.unlink()
        except Exception:
            pass


def bump_patch_version() -> str:
    env_path = WORKSPACE / "config" / "app.env"
    txt = env_path.read_text(encoding="utf-8")
    m_code = re.search(r"^APP_VERSION_CODE=(\d+)$", txt, re.M)
    m_name = re.search(r"^APP_VERSION_NAME=([^\r\n]+)$", txt, re.M)
    code = int(m_code.group(1)) + 1 if m_code else 30
    name = m_name.group(1).strip() if m_name else "2.5.11"
    parts = name.split(".")
    if len(parts) == 3 and parts[2].isdigit():
        new_name = f"{parts[0]}.{parts[1]}.{int(parts[2]) + 1}"
    else:
        new_name = f"{name}.{code}"
    txt = re.sub(r"^APP_VERSION_CODE=\d+$", f"APP_VERSION_CODE={code}", txt, flags=re.M)
    txt = re.sub(r"^APP_VERSION_NAME=[^\r\n]+$", f"APP_VERSION_NAME={new_name}", txt, flags=re.M)
    env_path.write_text(txt, encoding="utf-8")
    return f"{new_name} (code {code})"


async def run_agent_resilient(role: str, model: str, schema: dict, prompt: str):
    """Run an agent with automatic fallback on transient generation errors."""
    tiers = [model]
    if model != "flash":
        tiers.append("flash")
    else:
        tiers.append("inherit")
    last_err = None
    for idx, tier in enumerate(tiers):
        try:
            return await agent(
                role=role if idx == 0 else f"{role} (retry)",
                model=tier,
                schema=schema,
                prompt=prompt,
            )
        except Exception as exc:
            last_err = exc
            log(f"[{role}] transient failure on model={tier}: {str(exc)[:180]}")
    raise last_err


def reset_working_tree() -> None:
    git_run("reset", "--hard", "HEAD", check=False)
    git_run("clean", "-fd", "web/src/patches", "web/generated", "app/src/main/java", check=False)


def sync_state(state: dict, round_num: int, best_metric: float, last_metric: float | None, kept_delta: int = 0, disc_delta: int = 0, summary: str = "", apk_path: str = "", ver_label: str = "") -> None:
    now_iso = datetime.datetime.utcnow().isoformat() + "+00:00"
    state["round"] = round_num
    state["current_round"] = round_num
    state["completed_rounds"] = int(state.get("completed_rounds", 0)) + 1
    state["kept"] = int(state.get("kept", 0)) + kept_delta
    state["kept_rounds"] = state["kept"]
    state["discarded"] = int(state.get("discarded", 0)) + disc_delta
    state["discarded_rounds"] = state["discarded"]
    state["best_metric"] = best_metric
    state["last_metric"] = last_metric
    state["updated_at"] = now_iso
    if summary:
        state["last_round_summary"] = summary
    if apk_path:
        state["last_milestone_apk"] = apk_path
    if ver_label:
        state["last_version"] = ver_label
    write_json(STATE_FILE, state)


async def main() -> dict:
    max_rounds = int(args.get("max_rounds", 9)) if isinstance(args, dict) else 9
    state = read_json(STATE_FILE, {"round": 0, "best_metric": 0.0, "kept": 0, "discarded": 0})
    best_metric = float(state.get("best_metric") or 0.0)
    consecutive_failures = 0
    history = []

    if STOP_FILE.exists():
        log("STOP file already present — remove .evoforge/STOP to run evolution.")
        return {"stopped": True, "rounds": []}

    if best_metric <= 0.0:
        phase("baseline_check")
        ok, m, out = run_harness_check()
        if not ok or m is None:
            raise RuntimeError(f"Baseline harness failed before evolution:\n{out}")
        best_metric = m
        state["best_metric"] = best_metric
        write_json(STATE_FILE, state)
        log(f"Baseline verified: METRIC={best_metric}")

    for _ in range(max_rounds):
        if STOP_FILE.exists():
            log("Detected .evoforge/STOP — halting cleanly.")
            break
        if consecutive_failures >= 3:
            log("Circuit breaker triggered after 3 consecutive failures — halting cleanly.")
            break

        round_num = int(state.get("round", 0)) + 1
        phase(f"round_{round_num}_scout")
        log(f"=== EvoForge Round {round_num} (best METRIC={best_metric}) ===")

        scout_schema = {
            "type": "object",
            "properties": {
                "prd_id": {"type": "string"},
                "title": {"type": "string"},
                "slug": {"type": "string"},
                "spec_markdown": {"type": "string"},
            },
            "required": ["prd_id", "title", "slug", "spec_markdown"],
        }
        try:
            scout_res = await run_agent_resilient(
                role=f"EvoForge Scout R{round_num}",
                model="flash",
                schema=scout_schema,
                prompt=(
                    f"You are the EvoForge Scout for AgArmor-Android at {WORKSPACE}.\n"
                    "Read .evoforge/program.md, .evoforge/prd.json, .evoforge/CHANGELOG.md, "
                    "and list web/src/patches/ and app/src/main/java/com/agy/bridge/.\n"
                    "Pick the highest-priority pending item from prd.json (or if all pending items are done, "
                    "propose 1 concrete high-impact mobile UI/UX polish item that elevates Antigravity's visual feel, "
                    "ergonomics, or smoothness without bloating the app).\n"
                    "Return JSON with prd_id, concise title, short filename slug (a-z0-9_), and a crisp 40-70 line "
                    "spec_markdown specifying exact files to create/edit, guards, dark+light mode styling, and acceptance checks.\n"
                    "NEVER propose editing do_not_touch files or installing APKs."
                ),
            )
        except Exception as exc:
            log(f"Round {round_num} scout failed after retries: {exc}")
            consecutive_failures += 1
            sync_state(state, round_num, best_metric, None, disc_delta=1, summary=f"Scout error: {str(exc)[:100]}")
            continue

        SPEC_FILE.write_text(scout_res["spec_markdown"] + "\n", encoding="utf-8")
        log(f"Round {round_num} target: [{scout_res['prd_id']}] {scout_res['title']}")

        phase(f"round_{round_num}_engineer")
        eng_schema = {
            "type": "object",
            "properties": {
                "summary": {"type": "string"},
                "files_changed": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["summary", "files_changed"],
        }
        eng_res = {"summary": scout_res["title"], "files_changed": []}
        try:
            eng_res = await run_agent_resilient(
                role=f"EvoForge Engineer R{round_num}",
                model="inherit",
                schema=eng_schema,
                prompt=(
                    f"You are the EvoForge Principal Engineer working in {WORKSPACE}.\n"
                    "Read .evoforge/program.md and .evoforge/current_spec.md.\n"
                    "Implement ONLY the spec cleanly and completely:\n"
                    "- Keep every new web patch modular (<350 lines), IIFE-wrapped, idempotent with its window.__AG_*__ guard, "
                    "registered in web/src.manifest AND web/index.html (before bridge.core.js), and styled cleanly for BOTH dark and light modes.\n"
                    "- NEVER touch files listed in .evoforge/config.json do_not_touch (especially tools/agarmor_harness.py, oauth/**, CoreLauncher.java, CoreServerService.java, web/main.js).\n"
                    "- STRICTLY NEVER run `pm install` or touch the live com.agy package.\n"
                    "- After editing, run `python3 tools/agarmor_harness.py check` to verify exit 0 before calling finish."
                ),
            )
        except Exception as exc:
            log(f"Round {round_num} engineer error (will still check if changes on disk pass gate): {str(exc)[:180]}")

        phase(f"round_{round_num}_gate")
        ok, new_metric, gate_out = run_harness_check()
        if not ok:
            log(f"Round {round_num} gate failed on first pass — giving Engineer 1 repair pass.")
            try:
                await run_agent_resilient(
                    role=f"EvoForge Repair R{round_num}",
                    model="flash",
                    schema=eng_schema,
                    prompt=(
                        f"Your changes in {WORKSPACE} failed `tools/agarmor_harness.py check`.\n"
                        f"Gate output tail:\n{gate_out}\n\n"
                        "Fix ONLY the build/verification error without touching immutable files or running `pm install`, "
                        "re-verify with `python3 tools/agarmor_harness.py check`, and finish."
                    ),
                )
            except Exception as exc:
                log(f"Round {round_num} repair agent error: {str(exc)[:160]}")
            ok, new_metric, gate_out = run_harness_check()

        diff_text = git_run("diff", "--stat", check=False)
        full_diff = git_run("diff", check=False)[:18000]
        untracked = git_run("ls-files", "--others", "--exclude-standard", check=False)

        if not ok or new_metric is None or (not diff_text and not untracked):
            log(f"Round {round_num} DISCARD (gate failed or no changes).")
            reset_working_tree()
            consecutive_failures += 1
            sync_state(state, round_num, best_metric, new_metric, disc_delta=1, summary=f"DISCARD_GATE: {scout_res['title']}")
            with RESULTS_FILE.open("a", encoding="utf-8") as rf:
                rf.write(f"{round_num}\t{scout_res['prd_id']}\tDISCARD_GATE\t{best_metric}\t{scout_res['title']}\n")
            history.append({"round": round_num, "prd_id": scout_res["prd_id"], "status": "DISCARD_GATE"})
            continue

        phase(f"round_{round_num}_blind_evaluator")
        eval_schema = {
            "type": "object",
            "properties": {
                "spec_compliance": {"type": "string", "enum": ["PASS", "FAIL"]},
                "code_quality": {"type": "string", "enum": ["PASS", "FAIL"]},
                "verdict": {"type": "string", "enum": ["PASS", "REJECT"]},
                "notes": {"type": "string"},
            },
            "required": ["spec_compliance", "code_quality", "verdict", "notes"],
        }
        try:
            eval_res = await run_agent_resilient(
                role=f"Blind Evaluator R{round_num}",
                model="flash",
                schema=eval_schema,
                prompt=(
                    f"You are a skeptical Blind Two-Stage Evaluator for AgArmor-Android at {WORKSPACE}.\n"
                    "You have ZERO access to the Engineer's reasoning. Inspect .evoforge/current_spec.md and the diff/new files below.\n"
                    "Verify:\n"
                    "1) Spec compliance: feature actually implemented cleanly, registered in manifest/index.html if web patch, dark+light mode safe.\n"
                    "2) Code quality & safety: no syntax hazards, no do_not_touch violations, no pm install, no layout/scroll blockers.\n"
                    f"Metric: {best_metric} -> {new_metric}\n"
                    f"Diff stat:\n{diff_text}\nUntracked new files:\n{untracked}\n"
                    f"Diff excerpt:\n{full_diff}\n"
                    "Read any newly created files if needed, then return your verdict JSON."
                ),
            )
        except Exception as exc:
            log(f"Round {round_num} evaluator transient error — defaulting to safe REJECT: {str(exc)[:160]}")
            eval_res = {"spec_compliance": "FAIL", "code_quality": "FAIL", "verdict": "REJECT", "notes": f"Evaluator error: {exc}"}

        if eval_res["verdict"] == "PASS" and new_metric >= best_metric:
            ver_label = bump_patch_version()
            ok2, final_metric, _ = run_harness_check()
            if not ok2:
                git_run("checkout", "--", "config/app.env", check=False)
                final_metric = new_metric

            MILESTONE_DIR.mkdir(parents=True, exist_ok=True)
            slug = re.sub(r"[^a-z0-9_]+", "_", scout_res["slug"].lower()).strip("_")[:28] or f"r{round_num}"
            milestone_apk = MILESTONE_DIR / f"AgArmor-evo-r{round_num:02d}-{slug}.apk"
            if LATEST_APK.is_file():
                shutil.copyfile(LATEST_APK, milestone_apk)
                rotate_milestones(keep=5)

            prd = read_json(PRD_FILE, {"items": []})
            for item in prd.get("items", []):
                if item.get("id") == scout_res["prd_id"]:
                    item["status"] = "done"
            write_json(PRD_FILE, prd)

            best_metric = max(best_metric, float(final_metric or new_metric))
            sync_state(
                state,
                round_num,
                best_metric,
                float(final_metric or new_metric),
                kept_delta=1,
                summary=f"[{scout_res['prd_id']}] {scout_res['title']}",
                apk_path=str(milestone_apk),
                ver_label=ver_label,
            )

            ts = datetime.datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
            with CHANGELOG_FILE.open("a", encoding="utf-8") as cf:
                cf.write(
                    f"\n## Round {round_num} — [{scout_res['prd_id']}] {scout_res['title']} ({ts})\n"
                    f"- Version: `{ver_label}` | Metric: `{best_metric}`\n"
                    f"- Summary: {eng_res['summary']}\n"
                    f"- Evaluator: {eval_res['notes']}\n"
                    f"- Milestone APK: `{milestone_apk.name}`\n"
                )
            with RESULTS_FILE.open("a", encoding="utf-8") as rf:
                rf.write(f"{round_num}\t{scout_res['prd_id']}\tKEEP\t{best_metric}\t{scout_res['title']}\n")

            git_run("add", "-A")
            git_run("commit", "-m", f"evo(r{round_num}): [{scout_res['prd_id']}] {scout_res['title']} (metric={best_metric})")
            consecutive_failures = 0
            log(f"Round {round_num} KEPT -> METRIC={best_metric}, APK={milestone_apk.name}")
            notify_gateway(
                f"EvoForge R{round_num} ✓",
                f"{scout_res['title']} (METRIC={best_metric})",
                channel="agy_tasks",
            )
            history.append({
                "round": round_num,
                "prd_id": scout_res["prd_id"],
                "title": scout_res["title"],
                "status": "KEEP",
                "metric": best_metric,
                "apk": str(milestone_apk),
            })
        else:
            log(f"Round {round_num} REJECTED by Blind Evaluator: {eval_res['notes']}")
            reset_working_tree()
            consecutive_failures += 1
            sync_state(state, round_num, best_metric, new_metric, disc_delta=1, summary=f"REJECT: {scout_res['title']}")
            with RESULTS_FILE.open("a", encoding="utf-8") as rf:
                rf.write(f"{round_num}\t{scout_res['prd_id']}\tREJECT\t{new_metric}\t{eval_res['notes'][:120]}\n")
            history.append({
                "round": round_num,
                "prd_id": scout_res["prd_id"],
                "status": "REJECT",
                "notes": eval_res["notes"],
            })

    return {
        "best_metric": best_metric,
        "kept": state.get("kept", 0),
        "discarded": state.get("discarded", 0),
        "last_milestone_apk": state.get("last_milestone_apk", ""),
        "rounds": history,
    }


result = await main()
print(json.dumps(result, ensure_ascii=False, indent=2))
