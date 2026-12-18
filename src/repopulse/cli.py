import argparse
import json

from dataclasses import asdict
from . import __version__

from .commits import (
    get_commit_activity,
    get_commit_count,
    get_commit_history,
    get_current_branch,
    get_first_commit,
    get_latest_commit,
)
from .contributors import get_contributor_activity

from .git import (
    get_repository_root,
    has_commits,
    is_git_repository,
    is_working_tree_clean,
)
from .hotspots import (
    get_change_hotspots,
    get_code_churn,
    get_file_change_frequency,
)

from .health import (
    calculate_onboarding_health_score,
    get_onboarding_health_rating,
    get_missing_onboarding_signals,
    has_build_config,
    has_ci_workflow,
    has_gitignore,
    has_license,
    has_readme,
    has_test_directory,
)

def positive_int(value: str) -> int:
    """Return a positive integer for command-line arguments."""
    try:
        number = int(value)
    except ValueError as error:
        raise argparse.ArgumentTypeError(
            "must be a positive integer"
        ) from error

    if number < 1:
        raise argparse.ArgumentTypeError(
            "must be a positive integer"
        )

    return number


def health_score_threshold(value: str) -> int:
    """Return a valid onboarding-health threshold from 0 to 100."""
    try:
        score = int(value)
    except ValueError as error:
        raise argparse.ArgumentTypeError(
            "must be an integer from 0 to 100"
        ) from error

    if not 0 <= score <= 100:
        raise argparse.ArgumentTypeError(
            "must be an integer from 0 to 100"
        )

    return score

def create_parser() -> argparse.ArgumentParser:
    """Create the RepoPulse command-line argument parser."""
    parser = argparse.ArgumentParser(
        prog="repopulse",
        description="Analyze Git repositories and generate engineering insights.",
    )

    parser.add_argument(
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )

    subparsers = parser.add_subparsers(dest="command")

    analyze_parser = subparsers.add_parser(
        "analyze",
        help="Analyze a Git repository.",
    )


    analyze_parser.add_argument(
        "repository",
        nargs="?",
        default=".",
        help="Path to the Git repository (default: current directory).",
    )


    analyze_parser.add_argument(
        "--json",
        action="store_true",
        help="Output analysis results as JSON.",
    )

    analyze_parser.add_argument(
        "--limit",
        type=positive_int,
        default=5,
        help="Number of recent commits to display (default: 5).",
    )

    analyze_parser.add_argument(
        "--fail-under",
        type=health_score_threshold,
        metavar="SCORE",
        help=(
            "Exit with code 1 when onboarding health "
            "is below SCORE (0-100)."
        ),
    )

    return parser


def main() -> int:
    """Run the RepoPulse command-line interface."""
    parser = create_parser()
    args = parser.parse_args()

    if args.command != "analyze":
        parser.print_help()
        return 0

    if not is_git_repository(args.repository):
        print(
            f"Error: '{args.repository}' is not a Git repository."
        )
        return 1

    if not has_commits(args.repository):
        print(f"Error: '{args.repository}' has no commits.")
        return 1

    try:
        repository_root = get_repository_root(args.repository)
        readme_present = has_readme(repository_root)
        license_present = has_license(repository_root)
        ci_workflow_present = has_ci_workflow(repository_root)
        gitignore_present = has_gitignore(repository_root)
        test_directory_present = has_test_directory(
            repository_root
        )
        build_config_present = has_build_config(repository_root)
        onboarding_health_score = (
            calculate_onboarding_health_score(
                readme_present=readme_present,
                license_present=license_present,
                ci_workflow_present=ci_workflow_present,
                gitignore_present=gitignore_present,
                test_directory_present=test_directory_present,
                build_config_present=build_config_present,
            )
        )

        health_score_failed = (
            args.fail_under is not None
            and onboarding_health_score < args.fail_under
        )

        onboarding_health_rating = get_onboarding_health_rating(
            onboarding_health_score
        )
        missing_onboarding_signals = (
            get_missing_onboarding_signals(
                readme_present=readme_present,
                license_present=license_present,
                ci_workflow_present=ci_workflow_present,
                gitignore_present=gitignore_present,
                test_directory_present=test_directory_present,
                build_config_present=build_config_present,
            )
        )
        working_tree_clean = is_working_tree_clean(
            args.repository
        )
        branch = get_current_branch(args.repository)
        commit_count = get_commit_count(args.repository)
        first_commit = get_first_commit(args.repository)
        latest_commit = get_latest_commit(args.repository)
        commit_history = get_commit_history(
            args.repository,
            limit=args.limit,
        )
        commit_activity = get_commit_activity(args.repository)
        contributor_activity = get_contributor_activity(args.repository)
        file_changes = get_file_change_frequency(args.repository)
        change_hotspots = get_change_hotspots(args.repository)

        code_churn = get_code_churn(args.repository)

        if args.json:
            result = {
                "version": __version__,
                "repository": args.repository,
                "repository_root": repository_root,
                "readme_present": readme_present,
                "license_present": license_present,
                "ci_workflow_present": ci_workflow_present,
                "gitignore_present": gitignore_present,
                "test_directory_present": test_directory_present,
                "build_config_present": build_config_present,
                "onboarding_health_score": onboarding_health_score,
                "onboarding_health_rating": onboarding_health_rating,
                "missing_onboarding_signals": (
                    missing_onboarding_signals
                ),
                "working_tree_clean": working_tree_clean,
                "branch": branch,
                "total_commits": commit_count,
                "first_commit": asdict(first_commit),
                "latest_commit": asdict(latest_commit),
                "commit_history": [
                    asdict(commit) for commit in commit_history
                ],
                "commit_activity": commit_activity,
                "contributors": contributor_activity,
                "file_hotspots": file_changes,
                "code_churn": code_churn,
                "change_hotspots": change_hotspots,
            }

            print(json.dumps(result, indent=2))
            if health_score_failed:
                return 1

            return 0
      

        print()
        print("RepoPulse")
        print("────────────────────────────────────")
        print(f"Repository:    {args.repository}")
        print(f"Repository Root: {repository_root}")
        readme_status = "present" if readme_present else "missing"
        print(f"README:        {readme_status}")
        license_status = "present" if license_present else "missing"
        print(f"License:       {license_status}")
        ci_status = "present" if ci_workflow_present else "missing"
        print(f"CI Workflow:   {ci_status}")
        gitignore_status = (
            "present" if gitignore_present else "missing"
        )
        print(f".gitignore:    {gitignore_status}")
        test_directory_status = (
            "present" if test_directory_present else "missing"
        )
        print(f"Tests:         {test_directory_status}")
        build_config_status = (
            "present" if build_config_present else "missing"
        )
        print(f"Build Config:  {build_config_status}")
        print(
            f"Onboarding Health: {onboarding_health_score}/100"
        )
        print(f"Onboarding Rating: {onboarding_health_rating}")
        missing_signals_text = (
            ", ".join(missing_onboarding_signals) or "None"
        )
        print(f"Missing Signals: {missing_signals_text}")
        working_tree_status = (
            "clean" if working_tree_clean else "dirty"
        )
        print(f"Working Tree: {working_tree_status}")
        print(f"Branch:        {branch}")
        print(f"Total Commits: {commit_count}")

        print()
        print("First Commit")
        print("────────────────────────────────────")
        print(f"Hash:    {first_commit.hash}")
        print(f"Author:  {first_commit.author}")
        print(f"Date:    {first_commit.date}")
        print(f"Message: {first_commit.message}")

        print()
        print("Latest Commit")
        print("────────────────────────────────────")
        print(f"Hash:    {latest_commit.hash}")
        print(f"Author:  {latest_commit.author}")
        print(f"Date:    {latest_commit.date}")
        print(f"Message: {latest_commit.message}")

        print()
        print("Recent Activity")
        print("────────────────────────────────────")

        for commit in commit_history:
            print(f"{commit.date} | {commit.author} | {commit.message}")

        print()


        print("Commit Activity")
        print("────────────────────────────────────")

        for date, count in commit_activity.items():
            print(f"{date} | {count} commit(s)")

        print() 

        print("File Hotspots")
        print("────────────────────────────────────")

        for file_path, count in list(file_changes.items())[:10]:
            print(f"{file_path} | {count} change(s)")

        print()
        print("Code Churn")
        print("────────────────────────────────────")

        churn = code_churn

        for file_path, changes in list(churn.items())[:10]:
            print(
                f"{file_path} | "
                f"+{changes['additions']} / -{changes['deletions']}"
            )

        print()
        print("Change Hotspots")
        print("────────────────────────────────────")

        for hotspot in change_hotspots[:10]:
            print(
                f"{hotspot['file']} | "
                f"{hotspot['changes']} change(s) | "
                f"+{hotspot['additions']} / -{hotspot['deletions']} | "
                f"{hotspot['churn']} churn"
            )

        print()

        print("Contributor Activity")
        print("────────────────────────────────────")

        for author, count in contributor_activity.items():
            print(f"{author} | {count} commit(s)")

        print()

        if health_score_failed:
            print(
                f"Error: onboarding health score is below "
                f"{args.fail_under}."
            )
            return 1

        return 0
    except Exception as error:
        print(f"Error: {error}")
        return 1
