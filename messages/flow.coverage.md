# summary

Show which active Flows and paths have no tests.

# description

Read the coverage Salesforce recorded for each active Flow version and list the elements and paths that no Apex test or Flow test ran. This command does not run tests: run them with coverage first, for example with "sf apex run test --code-coverage". Coverage is the share of distinct elements that current tests ran, so it can differ slightly from the figures Salesforce reports. Results that Salesforce marks as stale do not count. Screen Flows are skipped because neither kind of test can run them. A path that ends the Flow without reaching another element cannot be measured.

# flags.min-coverage.summary

Minimum percentage of elements each Flow must have covered. Exit with status 1 if any Flow is below it.

# examples

- Show coverage for every active Flow:

  <%= config.bin %> <%= command.id %> --target-org MySandbox

- Fail CI if either Flow has less than 80% coverage:

  <%= config.bin %> <%= command.id %> --api-name Order_Processing --api-name Refund_Processing --min-coverage 80

# info.title

Flow test coverage: %s active Flows measured, %s without tests

# info.below-minimum

Below minimum

# warnings.stale

%s Flows have stale test results, which were not counted. Run the tests again to refresh them.

# warnings.no-coverage

Salesforce has no current coverage for any of these Flows. Run the tests with coverage first, for example "sf apex run test --code-coverage".

# warnings.screen-flows

Skipped %s screen Flows, which tests cannot run.
