"""Admin commands next to the pipeline: ``templates draft|list|review`` and ``feedback purge``.

Kept apart from ``cli.py`` (which only calls ``add_commands`` and ``run``) so the two stay easy to
merge. Both need ``DATABASE_URL``; ``templates draft`` also reads the raw store (``--raw-store``
before the command, as for the other commands).
"""

import argparse
from argparse import Namespace
from uuid import UUID

from sqlalchemy.orm import Session

COMMANDS = ("templates", "feedback")


def add_commands(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    t = sub.add_parser("templates", help="starter templates (SHR-05a): draft, list, review")
    tsub = t.add_subparsers(dest="action", required=True)
    d = tsub.add_parser("draft", help="draft first-year plans per BSc programme (unreviewed)")
    d.add_argument("--start-year", type=int, required=True, help="autumn of this year, e.g. 2027")
    d.add_argument("--programme", action="append", help="only this study line code (repeatable)")
    d.add_argument("--dry-run", action="store_true", help="print the report, store nothing")
    tsub.add_parser("list", help="every template with its id and review state")
    r = tsub.add_parser("review", help="approve (serve) or withdraw a template")
    r.add_argument("--id", type=UUID, required=True, dest="template_id")
    g = r.add_mutually_exclusive_group(required=True)
    g.add_argument("--approve", action="store_true", help="mark reviewed: listed and served")
    g.add_argument("--unapprove", action="store_true", help="withdraw it again")
    f = sub.add_parser("feedback", help="feedback retention (FDB-04)")
    fsub = f.add_subparsers(dest="action", required=True)
    p = fsub.add_parser("purge", help="delete feedback older than --days or resolved")
    p.add_argument("--days", type=int, default=90)


def run(args: Namespace) -> int:
    from dtuca.db.session import make_engine

    engine = make_engine()
    try:
        with Session(engine, expire_on_commit=False) as session:
            if args.command == "feedback":
                from dtuca.tools.feedback import purge_feedback

                print(f"purged {purge_feedback(session, args.days)} feedback rows")
                return 0
            return _templates(args, session)
    finally:
        engine.dispose()


def _templates(args: Namespace, session: Session) -> int:
    from dtuca.pipeline.fetch import RawStore
    from dtuca.pipeline.templates import (
        TemplateError,
        all_templates,
        draft_all,
        format_report,
        set_reviewed,
    )

    try:
        if args.action == "draft":
            release, year, results = draft_all(
                session,
                RawStore(args.raw_store),
                args.start_year,
                programmes=args.programme,
                dry_run=args.dry_run,
            )
            print("\n".join(format_report(release, year, results, args.start_year)))
        elif args.action == "list":
            for p in all_templates(session):
                state = "reviewed" if p.reviewed else "DRAFT"
                print(f"{p.id}  {state:<8}  {p.programme_code}  {p.start_term}  {p.title}")
        else:
            plan = set_reviewed(session, args.template_id, args.approve)
            print(f"{plan.id} is now {'reviewed (served)' if plan.reviewed else 'a draft'}")
    except TemplateError as e:
        print(e)
        return 1
    return 0
