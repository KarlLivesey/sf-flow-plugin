# summary

Write a Markdown report of the Flow changes on a branch.

# description

Compare local Flow files with the commit where the current branch left its base branch, and summarise the result for a pull request. The report lists added, changed and removed Flows, the parent Flows that depend on them, changes to the context they run in, trigger order on the objects they act on, and lint and subflow findings. It reads tracked files only, including uncommitted edits, and needs no org. Parents and trigger order cover only the Flows in the source directory.

# flags.source-dir.summary

Directory to scan recursively for local .flow-meta.xml files.

# flags.base.summary

Branch or commit that the pull request targets, such as origin/main.

# flags.lint.summary

Lint added and changed Flows with Salesforce Code Analyzer. Use --no-lint to leave this out.

# flags.fail-on.summary

Return exit status 1 when a finding has this severity or worse, after writing the report. By default findings do not affect the exit status.

# flags.output-file.summary

Write the report to this file instead of the terminal.

# flags.no-prompt.summary

Do not offer to install Salesforce Code Analyzer when it is missing.

# examples

- Show what this branch changes:

  <%= config.bin %> <%= command.id %> --source-dir force-app/main/default/flows --base origin/main

- Write a report for a pull request comment and fail on errors:

  <%= config.bin %> <%= command.id %> --source-dir force-app/main/default/flows --base origin/main --output-file flow-report.md --fail-on error

- Leave out linting, so Salesforce Code Analyzer is not needed:

  <%= config.bin %> <%= command.id %> --source-dir force-app/main/default/flows --base origin/main --no-lint

# info.wrote-output

Wrote Flow report to %s.
