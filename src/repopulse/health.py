from pathlib import Path


README_FILENAMES = {
    "readme",
    "readme.md",
    "readme.rst",
    "readme.txt",
}

LICENSE_FILENAMES = {
    "license",
    "license.md",
    "license.txt",
    "copying",
    "copying.txt",
}


def has_readme(repository_root: str) -> bool:
    """
    Check whether the repository root contains a README file.

    Args:
        repository_root: Absolute path to the repository root.

    Returns:
        True if a supported README file exists, otherwise False.
    """
    root = Path(repository_root)

    return any(
        path.is_file()
        and path.name.lower() in README_FILENAMES
        for path in root.iterdir()
    )


def has_license(repository_root: str) -> bool:
    """
    Check whether the repository root contains a license file.

    Args:
        repository_root: Absolute path to the repository root.

    Returns:
        True if a supported license file exists, otherwise False.
    """
    root = Path(repository_root)

    return any(
        path.is_file()
        and path.name.lower() in LICENSE_FILENAMES
        for path in root.iterdir()
    )


def has_ci_workflow(repository_root: str) -> bool:
    """
    Check whether the repository contains a GitHub Actions workflow.

    Args:
        repository_root: Absolute path to the repository root.

    Returns:
        True if a GitHub Actions workflow file exists, otherwise False.
    """
    workflow_directory = (
        Path(repository_root) / ".github" / "workflows"
    )

    if not workflow_directory.is_dir():
        return False

    return any(
        path.is_file()
        and path.suffix.lower() in {".yml", ".yaml"}
        for path in workflow_directory.iterdir()
    )


def has_gitignore(repository_root: str) -> bool:
    """
    Check whether the repository root contains a .gitignore file.

    Args:
        repository_root: Absolute path to the repository root.

    Returns:
        True if a .gitignore file exists, otherwise False.
    """
    gitignore_path = Path(repository_root) / ".gitignore"

    return gitignore_path.is_file()


TEST_DIRECTORY_NAMES = {
    "test",
    "tests",
    "spec",
    "specs",
}


def has_test_directory(repository_root: str) -> bool:
    """
    Check whether the repository root contains a common test directory.

    Args:
        repository_root: Absolute path to the repository root.

    Returns:
        True if a supported test directory exists, otherwise False.
    """
    root = Path(repository_root)

    return any(
        (root / directory_name).is_dir()
        for directory_name in TEST_DIRECTORY_NAMES
    )


BUILD_CONFIG_FILENAMES = {
    "pyproject.toml",
    "setup.py",
    "setup.cfg",
    "package.json",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "cargo.toml",
    "go.mod",
    "makefile",
}


def has_build_config(repository_root: str) -> bool:
    """
    Check whether the repository root contains a common build configuration.

    Args:
        repository_root: Absolute path to the repository root.

    Returns:
        True if a supported build configuration file exists, otherwise False.
    """
    root = Path(repository_root)

    return any(
        path.is_file()
        and path.name.lower() in BUILD_CONFIG_FILENAMES
        for path in root.iterdir()
    )


def calculate_onboarding_health_score(
    *,
    readme_present: bool,
    license_present: bool,
    ci_workflow_present: bool,
    gitignore_present: bool,
    test_directory_present: bool,
    build_config_present: bool,
) -> int:
    """
    Calculate an onboarding health score from repository signals.

    Each available signal has equal weight.

    Returns:
        A score from 0 to 100.
    """
    signals = (
        readme_present,
        license_present,
        ci_workflow_present,
        gitignore_present,
        test_directory_present,
        build_config_present,
    )

    return round(sum(signals) / len(signals) * 100)


def get_onboarding_health_rating(score: int) -> str:
    """
    Return a human-readable rating for an onboarding health score.

    Args:
        score: Onboarding health score from 0 to 100.

    Returns:
        A rating describing the score range.
    """
    if score == 100:
        return "Excellent"

    if score >= 67:
        return "Good"

    if score >= 34:
        return "Fair"

    return "Needs Attention"


def get_missing_onboarding_signals(
    *,
    readme_present: bool,
    license_present: bool,
    ci_workflow_present: bool,
    gitignore_present: bool,
    test_directory_present: bool,
    build_config_present: bool,
) -> list[str]:
    """
    Return the names of onboarding signals missing from a repository.

    Returns:
        A list of missing signal names in display order.
    """
    signals = {
        "README": readme_present,
        "License": license_present,
        "CI workflow": ci_workflow_present,
        ".gitignore": gitignore_present,
        "Test directory": test_directory_present,
        "Build configuration": build_config_present,
    }

    return [
        signal_name
        for signal_name, is_present in signals.items()
        if not is_present
    ]
