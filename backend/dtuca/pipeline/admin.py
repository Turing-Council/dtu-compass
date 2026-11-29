"""Admin commands next to the pipeline: ``templates draft|list|review``, ``feedback purge`` and
``users create`` / ``tokens create|list|revoke`` (personal access tokens until web sign-in exists).

Kept apart from ``cli.py`` (which only calls ``add_commands`` and ``run``) so the two stay easy to
merge. Both need ``DATABASE_URL``.
"""

import argparse
import sys
from argparse import Namespace
from uuid import UUID

from sqlalchemy.orm import Session

COMMANDS = ("templates", "feedback", "users", "tokens")


def add_commands(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    t = sub.add_parser("templates", help="starter templates (SHR-05a): draft, list, review")
    tsub = t.add_subparsers(dest="action", required=True)
    d = tsub.add_parser("draft", help="draft first-year plans per BSc programme (unreviewed)")
    d.add_argument("--start-year", type=int, required=True, help="autumn of this year, e.g. 2027")
    d.add_argument("--programme", action="append", help="only this study line code (repeatable)")
    d.add_argument("--dry-run", action="store_true", help="print the report, store nothing")
    tsub.add_parser("list", help="every template with its id and review state")
    r = tsub.add_parser("review", help="approve (serve) or withdraw a template")
    r.add_argument(
        "--id", type=UUID, dest="template_id", help="the template id (from draft or list)"
    )
    r.add_argument("--programme", help="or: the study line code, with --start-year")
    r.add_argument("--start-year", type=int, help="or: the autumn start year, with --programme")
    g = r.add_mutually_exclusive_group(required=True)
    g.add_argument("--approve", action="store_true", help="mark reviewed: listed and served")
    g.add_argument("--unapprove", action="store_true", help="withdraw it again")
    f = sub.add_parser("feedback", help="feedback retention (FDB-04)")
    fsub = f.add_subparsers(dest="action", required=True)
    p = fsub.add_parser("purge", help="delete feedback older than --days or resolved")
    p.add_argument("--days", type=int, default=90)
    u = sub.add_parser("users", help="accounts for testing (AGT-07): create")
    usub = u.add_subparsers(dest="action", required=True)
    uc = usub.add_parser("create", help="a user without a sign-in identity; prints the user id")
    uc.add_argument("--display-name", required=True)
    uc.add_argument("--programme", help="study line code")
    k = sub.add_parser("tokens", help="personal access tokens: create, list, revoke")
    ksub = k.add_subparsers(dest="action", required=True)
    kc = ksub.add_parser("create", help="prints the token ONCE; only its hash is stored")
    kc.add_argument("--user", type=UUID, required=True, dest="user_id")
    kc.add_argument("--name", default="cli token")
    kc.add_argument(
        "--scopes", type=lambda t: [x.strip() for x in t.split(",") if x.strip()], required=True
    )
    kl = ksub.add_parser("list", help="a user's tokens (never the token itself)")
    kl.add_argument("--user", type=UUID, required=True, dest="user_id")
    kr = ksub.add_parser("revoke", help="stop a token working at once")
    kr.add_argument("--id", type=UUID, required=True, dest="token_id")


def run(args: Namespace) -> int:
    from dtuca.db.session import make_engine

    engine = make_engine()
    try:
        with Session(engine, expire_on_commit=False) as session:
            if args.command == "feedback":
                from dtuca.tools.feedback import purge_feedback

                print(f"purged {purge_feedback(session, args.days)} feedback rows")
                return 0
            if args.command in ("users", "tokens"):
                return _accounts(args, session)
            return _templates(args, session)
    finally:
        engine.dispose()


def _accounts(args: Namespace, session: Session) -> int:
    from sqlalchemy import select

    from dtuca import auth
    from dtuca.db.models import PersonalToken

    with session.begin():
        if args.command == "users":
            print(auth.create_user(session, args.display_name, args.programme).id)
        elif args.action == "create":
            try:
                row, token = auth.create_token(session, args.user_id, args.name, args.scopes)
            except ValueError as e:
                print(e, file=sys.stderr)
                return 2
            print(f"token id: {row.id}\nscopes:   {','.join(row.scopes)}")
            print(f"token:    {token}\n(shown once: it cannot be shown again)")
        elif args.action == "list":
            for t in session.scalars(
                select(PersonalToken).where(PersonalToken.user_id == args.user_id)
            ):
                state = "revoked" if t.revoked_at else "active"
                print(f"{t.id}  {state:<7}  {','.join(t.scopes)}  used {t.last_used_at}  {t.name}")
        elif auth.revoke_token(session, args.token_id):
            print("revoked")
        else:
            print("no such active token", file=sys.stderr)
            return 1
    return 0


def _templates(args: Namespace, session: Session) -> int:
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
            plan = set_reviewed(
                session,
                args.template_id,
                args.approve,
                programme=args.programme,
                start_year=args.start_year,
            )
            print(f"{plan.id} is now {'reviewed (served)' if plan.reviewed else 'a draft'}")
    except TemplateError as e:
        print(e)
        return 1
    return 0
