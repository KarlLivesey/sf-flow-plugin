# summary

Find literal values and references across Flow metadata.

# description

Search local XML or selected org versions for a literal substring. Use --exact to match the entire stored value. Both modes ignore case unless you add --case-sensitive. Component filters inspect explicit metadata fields. For example, a field reference can include a resource name. Search cannot infer runtime dependencies.

# examples

- sf flow search --source-dir force-app/main/default/flows --query Account --kind object
- sf flow search --source-dir force-app/main/default/flows --kind subflow --query Legacy_Flow --exact --fail-on-match --json

# flags.query.summary

Literal value to find in Flow metadata.

# flags.kind.summary

Restrict matches to a kind of metadata reference.

# flags.case-sensitive.summary

Match letter case exactly.

# flags.exact.summary

Match the entire metadata value, including any qualifiers.

# flags.fail-on-match.summary

Return exit status 1 if any matches are found and keep the full report.
