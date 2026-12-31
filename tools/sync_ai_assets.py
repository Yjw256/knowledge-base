#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/sync_ai_assets.py — 豆包 ↔ TeleAgent 规则（.md）与技能（Skill）同步主入口（WorkBuddy 不参与同步）

用法：
  python tools/sync_ai_assets.py --dry-run              # 预览（默认，不写任何客户端文件）
  python tools/sync_ai_assets.py --apply                # 正式双向合并
  python tools/sync_ai_assets.py --resolve 技能名=doubao|teleagent|keep [--apply]
      # 冲突裁决（只传 --resolve 不加 --apply 也会执行裁决本身；加 --apply 则连同普通合并一起做）
      # 加 --dry-run 时只做预览绝不写入。

所有产物写入仓库外「AI同步中心」目录，绝不进 git；WorkBuddy 完全不碰。
"""

import argparse
import datetime as _dt
import json
import sys
from pathlib import Path

from sync_ai_lib import (
    SYNC_CENTER, LIBRARY_DIR, RULES_DIR, BACKUPS_DIR, CONFIGS_DIR, CONFLICTS_DIR,
    atomic_write_text, write_json, new_backup_dir, cleanup_old_backups,
    copy_skill_tree, skill_files_map, dir_digest,
    get_doubao_primary_skills, get_teleagent_paths,
    collect_doubao_skills, collect_teleagent_skills, detect_external_deps,
)
from sync_ai_rules import (
    collect_rules, upsert_kb_sync_block, update_teleagent_metadata,
    load_resolutions, save_resolutions, stage_conflict_to_library,
    resolve_one_conflict, write_mcp_configs,
    preview_lines, diff_summary, dir_total_bytes, dir_mtime_str,
)


def run_sync(dry_run: bool, apply_flag: bool, resolutions_to_apply: list,
             include_all_ta: bool = False, publish_public_summary: bool = False) -> dict:
    do_write = bool(apply_flag and not dry_run)
    if resolutions_to_apply and not dry_run and not apply_flag:
        # 只传 --resolve（未显式 --apply、未显式 --dry-run）时仅执行裁决本身，不自动合并其他冲突
        do_write = True

    only_resolve = bool(resolutions_to_apply) and not apply_flag and not dry_run
    do_general_merge = (not only_resolve)

    SYNC_CENTER.mkdir(parents=True, exist_ok=True)
    LIBRARY_DIR.mkdir(parents=True, exist_ok=True)

    ta_paths = get_teleagent_paths()
    db_skills_map = collect_doubao_skills()
    ta_skills_map, ta_skipped = collect_teleagent_skills(ta_paths, include_all=include_all_ta)

    db_primary_skills = get_doubao_primary_skills()
    ta_primary_skills = ta_paths["primary_skills"]
    resolutions = load_resolutions()

    report = {
        "ok": True,
        "mode": "dry-run" if not do_write else ("resolve-only" if only_resolve else "apply"),
        "time": _dt.datetime.now().isoformat(timespec="seconds"),
        "doubao_skills_count": len(db_skills_map),
        "teleagent_selected_skills_count": len(ta_skills_map),
        "teleagent_skipped_skills_count": len([s for s in ta_skipped]),
        "added_to_doubao": [],
        "added_to_teleagent": [],
        "already_synced": [],
        "skipped_for_doubao": [],
        "platform_kept_separate": [],
        "conflicts": [],
        "resolved_keep": [],
        "conflicts_resolved": [],
        "skipped_teleagent_platform_or_hub": [
            {"name": s["name"], "reason": s.get("skip_reason", "")} for s in ta_skipped
        ],
        "note_skipped_scope": "上面列表中的 TeleAgent 技能表示「不会自动复制到豆包」，但它们若与豆包同名且内容不同，仍会在 conflicts 里按同名冲突规则保护双方原件。",
        "external_dependencies": {},
        "metadata_registered": [],
        "metadata_updated": [],
        "rules_archived": [],
        "rules_agents_md_changed": False,
        "backups_dir": str(backup_dir) if (backup_dir := (new_backup_dir() if do_write else Path(""))) and do_write else None,
        "workbuddy_touched": False,
        "notes": [
            "同名不同内容的技能默认保持双方原目录不变，需网页按钮或 --resolve 裁决后才替换（替换前强制备份）。",
            "WorkBuddy 不参与本次规则与技能同步。",
        ],
        "errors": [],
    }

    for info in list(db_skills_map.values()) + list(ta_skills_map.values()):
        txt = (info["dir"] / "SKILL.md").read_text(encoding="utf-8", errors="replace")
        deps = info.get("external_deps") or detect_external_deps(txt)
        if deps:
            report["external_dependencies"][info["name"]] = deps

    # 1) 处理显式冲突裁决
    parsed_resolves = []
    for item in resolutions_to_apply:
        if "=" not in item:
            raise ValueError(f"--resolve 参数格式应为 技能名=doubao|teleagent|keep，收到：{item}")
        k, v = item.split("=", 1)
        parsed_resolves.append((k.strip(), v.strip().lower()))

    if parsed_resolves:
        if do_write:
            for name in {k for k, _ in parsed_resolves}:
                db_info, ta_info = db_skills_map.get(name), ta_skills_map.get(name)
                if db_info and ta_info:
                    stage_conflict_to_library(name, db_info["dir"], ta_info["dir"])
            for name, dec in parsed_resolves:
                resolve_one_conflict(name, dec, db_primary_skills, ta_primary_skills,
                                     ta_paths, backup_dir, report, resolutions)
            db_skills_map = collect_doubao_skills()
            ta_skills_map, ta_skipped = collect_teleagent_skills(ta_paths, include_all=include_all_ta)
        else:
            for name, dec in parsed_resolves:
                report["conflicts_resolved"].append({"skill": name, "adopted": dec, "preview_only": True})

    # 2) 双向普通合并（仅在非仅裁决模式下执行）
    from sync_ai_lib import EXCLUDE_PLATFORM_SKILLS
    if do_general_merge:
        all_names = sorted(set(db_skills_map.keys()) | set(ta_skills_map.keys()))
        ta_touched_for_meta = {}
        for name in all_names:
            in_db, in_ta = name in db_skills_map, name in ta_skills_map
            if in_db and name.lower() in EXCLUDE_PLATFORM_SKILLS and not in_ta:
                # 平台专属名豆包有而 TeleAgent 没有：不往 TeleAgent 塞运行时绑定技能
                report["platform_kept_separate"].append(name)
                continue
            if in_db and not in_ta:
                # TeleAgent 磁盘上确实没有同名技能，才复制过去
                if do_write:
                    dst = ta_primary_skills / name
                    if dst.exists():
                        report["errors"].append(f"跳过写入 {name}：目标目录已存在（防覆盖保护）")
                        continue
                    try:
                        copy_skill_tree(db_skills_map[name]["dir"], dst)
                        report["added_to_teleagent"].append(name)
                        ta_touched_for_meta[name] = dst
                    except Exception as ex:
                        report["errors"].append(f"复制 {name} 到 TeleAgent 失败：{ex}")
                else:
                    report["added_to_teleagent"].append(name)
            elif in_ta and not in_db:
                # 豆包没有，仅当 TeleAgent 侧该技能适合并入豆包时才复制
                if not ta_skills_map[name].get("eligible_for_doubao", True):
                    report["skipped_for_doubao"].append(name)
                    continue
                if do_write:
                    dst = db_primary_skills / name
                    if dst.exists():
                        report["errors"].append(f"跳过写入豆包 {name}：目标目录已存在（防覆盖保护）")
                        continue
                    try:
                        copy_skill_tree(ta_skills_map[name]["dir"], dst)
                        report["added_to_doubao"].append(name)
                    except Exception as ex:
                        report["errors"].append(f"复制 {name} 到豆包失败：{ex}")
                else:
                    report["added_to_doubao"].append(name)
            else:
                if name.lower() in EXCLUDE_PLATFORM_SKILLS:
                    report["platform_kept_separate"].append(name)
                    continue
                db_d, ta_d = db_skills_map[name], ta_skills_map[name]
                if db_d["files"] == ta_d["files"]:
                    report["already_synced"].append(name)
                    continue
                keep_rec = resolutions.get(name)
                if keep_rec and keep_rec.get("decision") == "keep":
                    if (keep_rec.get("doubao_digest") == dir_digest(db_d["files"])
                            and keep_rec.get("teleagent_digest") == dir_digest(ta_d["files"])):
                        report["resolved_keep"].append(name)
                        continue
                if do_write:
                    stage_conflict_to_library(name, db_d["dir"], ta_d["dir"])
                added_l, removed_l = diff_summary(db_d["dir"], ta_d["dir"])
                report["conflicts"].append({
                    "name": name,
                    "doubao_files": len(db_d["files"]),
                    "teleagent_files": len(ta_d["files"]),
                    "doubao_bytes": dir_total_bytes(db_d["files"], db_d["dir"]),
                    "teleagent_bytes": dir_total_bytes(ta_d["files"], ta_d["dir"]),
                    "doubao_modified": dir_mtime_str(db_d["dir"]),
                    "teleagent_modified": dir_mtime_str(ta_d["dir"]),
                    "skill_md_lines_added_in_ta": added_l,
                    "skill_md_lines_removed_in_ta": removed_l,
                    "doubao_preview": preview_lines(db_d["dir"] / "SKILL.md", 16),
                    "teleagent_preview": preview_lines(ta_d["dir"] / "SKILL.md", 16),
                    "doubao_desc": db_d.get("desc", ""),
                    "teleagent_desc": ta_d.get("desc", ""),
                    "external_deps_doubao": detect_external_deps((db_d["dir"] / "SKILL.md").read_text(encoding="utf-8", errors="replace")),
                    "external_deps_teleagent": ta_d.get("external_deps", []),
                })

        # 3) 规则归档与 AGENTS.md 幂等标记块（仅正式同步时写入）
        if do_write:
            rules = collect_rules(ta_paths)
            report["rules_archived"] = [f"{r['source']}/{r['filename']}" for r in rules]
            for r in rules:
                out_p = RULES_DIR / r["source"] / r["filename"]
                if not out_p.is_file() or out_p.read_text(encoding="utf-8-sig", errors="replace") != r["text"]:
                    atomic_write_text(out_p, r["text"])

            agent_md = ta_paths.get("agent_md")
            if agent_md and agent_md.is_file():
                orig_text = agent_md.read_text(encoding="utf-8-sig")
                new_text = upsert_kb_sync_block(orig_text)
                if new_text != orig_text:
                    b_ag = backup_dir / "agents-md-backup" / "TeleAgent-AGENTS.md"
                    b_ag.parent.mkdir(parents=True, exist_ok=True)
                    import shutil
                    shutil.copy2(agent_md, b_ag)
                    atomic_write_text(agent_md, new_text)
                    report["rules_agents_md_changed"] = True

            update_teleagent_metadata(ta_paths, backup_dir, ta_touched_for_meta, report)
            cleanup_old_backups(keep=10)
            write_mcp_configs()
            write_json(SYNC_CENTER / "last-sync-report.json", report)
        else:
            rules = collect_rules(ta_paths)
            report["rules_archived"] = [f"{r['source']}/{r['filename']}" for r in rules]
            write_json(SYNC_CENTER / "last-dry-run-report.json", report)
    else:
        write_json(SYNC_CENTER / "last-resolve-report.json", report)

    if publish_public_summary:
        summary = {
            "skills": [
                {"name": n,
                 "origin": ("双方共有" if n in db_skills_map and n in ta_skills_map else ("仅豆包" if n in db_skills_map else "仅 TeleAgent")),
                 "desc": (db_skills_map.get(n) or ta_skills_map.get(n) or {}).get("desc", "")[:40]}
                for n in sorted(set(db_skills_map) | set(ta_skills_map))
            ],
            "note": "仅技能名称与一句话摘要，不含规则正文或私人路径；仍只保存在本机 AI同步中心目录，不上传 GitHub。",
        }
        write_json(CONFIGS_DIR / "public-summary.json", summary)
        report["public_summary_written"] = str(CONFIGS_DIR / "public-summary.json")

    report["summary"] = {
        "will_or_did_add_to_doubao": len(report["added_to_doubao"]),
        "will_or_did_add_to_teleagent": len(report["added_to_teleagent"]),
        "already_synced": len(report["already_synced"]),
        "pending_conflicts": len(report["conflicts"]),
        "kept_conflicts": len(set(report["resolved_keep"])),
        "conflicts_resolved_count": len(report["conflicts_resolved"]),
    }
    return report


def main():
    parser = argparse.ArgumentParser(description="豆包与 TeleAgent 规则和技能双向同步（WorkBuddy 不参与）")
    parser.add_argument("--dry-run", action="store_true", help="只预览不写入")
    parser.add_argument("--apply", action="store_true", help="正式执行同步写入")
    parser.add_argument("--resolve", action="append", default=[], help="冲突裁决：技能名=doubao|teleagent|keep（可重复）")
    parser.add_argument("--include-all-teleagent-skills", action="store_true", help="连官方广场非个人技能也并入豆包")
    parser.add_argument("--publish-public-summary", action="store_true", help="生成脱敏摘要到本地 AI同步中心（默认关闭）")
    args = parser.parse_args()
    try:
        if args.dry_run:
            rep = run_sync(True, False, args.resolve, args.include_all_teleagent_skills, args.publish_public_summary)
        elif args.apply:
            rep = run_sync(False, True, args.resolve, args.include_all_teleagent_skills, args.publish_public_summary)
        else:
            rep = run_sync(not bool(args.resolve), False, args.resolve, args.include_all_teleagent_skills, args.publish_public_summary)
        print(json.dumps(rep, ensure_ascii=False, indent=2))
        sys.exit(0)
    except Exception as ex:
        print(json.dumps({"ok": False, "error": str(ex)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == "__main__":
    main()
