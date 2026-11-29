"""AGT-13 scaffold: which tool backs each UI capability (02-architecture §5.3).

``tests/tools/test_capabilities.py`` fails when a row names a tool that is neither registered nor
in ``PLANNED``. Move a name out of ``PLANNED`` when its tool lands. The second half of AGT-13
(the web client calls only generated or allow-listed endpoints) needs the web client first.
"""

CAPABILITIES: dict[str, tuple[str, ...]] = {
    "Search, facets, ranges, exclusions, sort presets, facet counts, summary stats": (
        "search_courses",
    ),
    "Fits my plan, fill this term": ("search_courses", "recommend_courses"),
    "Course page, history by year, compare courses, teacher's other courses": (
        "get_courses",
        "search_courses",
    ),
    "Valid values for every filter": ("get_dataset_info",),
    "Recommender: basket, interests, breakdown, unlocked courses": ("recommend_courses",),
    "Studieplan paste import": ("parse_study_planner_text", "create_plan", "edit_plan"),
    "Local plan: checks, link export, link import": ("validate_plan", "make_plan_link"),
    "Create, duplicate, fork, start from a template": ("create_plan", "get_shared_plan"),
    "Add, move, remove, status, grade, suggested, title, tags, ECTS target": ("edit_plan",),
    "Undo and history, compare two plans": ("restore_plan_version", "get_plan"),
    "Share, link-only, reset link, share grades, delete": ("set_sharing", "delete_plan"),
    "Gallery, templates, star": ("list_templates", "get_shared_plan", "star_plan"),
    "Profile: programme, start term, language": ("get_me", "update_me"),
    "iCal export": ("export_plan",),
    "Report a data issue on a course": ("report_data_issue",),
}

PLANNED = frozenset(
    {
        "create_plan",
        "delete_plan",
        "edit_plan",
        "export_plan",
        "get_me",
        "get_plan",
        "get_shared_plan",
        "list_templates",
        "make_plan_link",
        "parse_study_planner_text",
        "recommend_courses",
        "report_data_issue",
        "restore_plan_version",
        "set_sharing",
        "star_plan",
        "update_me",
        "validate_plan",
    }
)
