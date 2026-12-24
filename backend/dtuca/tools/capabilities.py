"""AGT-13 scaffold: which tool backs each UI capability (02-architecture §5.3).

``tests/tools/test_capabilities.py`` fails when a row names a tool that is neither registered nor
in ``PLANNED``. Move a name out of ``PLANNED`` when its tool lands. The second half of AGT-13
(the web client calls only generated or allow-listed endpoints) needs the web client first.
"""

CAPABILITIES: dict[str, tuple[str, ...]] = {
    "Search, facets, ranges, exclusions, sort presets, facet counts, summary stats": (
        "search_courses",
    ),
    "Say what you want in a sentence: it becomes editable filters": ("parse_search_intent",),
    "Fits my plan, fill this term": ("search_courses", "recommend_courses"),
    "Course page, history by year, similar courses, compare courses, teacher's other courses": (
        "get_courses",
        "search_courses",
        "recommend_courses",
    ),
    "Valid values for every filter": ("get_dataset_info",),
    "Recommender: basket, interests, breakdown, unlocked courses": ("recommend_courses",),
    "Studieplan paste import": ("parse_study_planner_text", "create_plan", "edit_plan"),
    "MSc programme rules and progress ring, category of each course": (
        "get_curriculum",
        "validate_plan",
        "get_plan",
        "get_dataset_info",
    ),
    "Local plan: checks, link export, link import": ("validate_plan", "make_plan_link"),
    "Create, duplicate, fork, start from a template": ("create_plan", "get_shared_plan"),
    "Add, move, remove, status, grade, suggested, title, tags, ECTS target": ("edit_plan",),
    "Undo and history, compare two plans": ("restore_plan_version", "get_plan"),
    "Share by link, with status or grades if chosen": ("make_plan_link",),
    "Close a plan opened before, delete": ("set_sharing", "delete_plan"),
    "Gallery, templates, star": ("list_templates", "get_shared_plan", "star_plan"),
    "Profile: programme, start term, language": ("get_me", "update_me"),
    "iCal export": ("export_plan",),
    "Report a data issue on a course": ("report_data_issue",),
    "Approve or reject an agent's request": ("list_approvals", "decide_approval"),
    "Display name": ("update_display_name",),
    "Export my data": ("export_my_data",),
    "Personal access tokens: create, list, revoke (web only)": (
        "create_personal_token",
        "list_personal_tokens",
        "revoke_personal_token",
    ),
}

PLANNED = frozenset({"star_plan"})
