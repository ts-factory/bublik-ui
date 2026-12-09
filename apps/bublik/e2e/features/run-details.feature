# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2024-2026 OKTET LTD
#
# Implemented by apps/bublik/e2e/run-details.spec.ts — see features/README.md.

Feature: Run details

  As an engineer investigating a test session, I open a run to read its metadata,
  walk the package/test tree, open the result table of an individual test, and
  jump from a result to its log, history or measurements.

  Background:
    Given I am signed in

  @smoke
  Scenario: Run details show the metadata recorded in the manifest
    Given the fixture manifest describes an imported run
    When I open that run's page
    Then the info card shows the run id
    And the info card shows the conclusion

  Scenario: Exposing the run info reveals the full detail set
    Given I open an imported run's page
    When I expose the full run info
    Then the info card also shows the run status and duration

  Scenario: Expanding a package reveals the tests it contains
    Given I open an imported run's page
    When I expand the first collapsed package of the tree
    Then more rows are shown than before

  # The project's default columns rarely list Duration, Objective and Notes.
  # They still sit next to the tree rather than trailing the hidden total
  # columns.
  @run
  Scenario: Duration, Objective and Notes lead the Columns menu by default
    Given I open an imported run's page without a saved column order
    When I open the Columns menu
    Then Duration, Objective and Notes are listed first

  # Nor do they list the totals, which still lead the columns they total
  # instead of trailing the menu and the table header.
  @run
  Scenario: Each total leads the columns it totals in the Columns menu
    Given I open an imported run's page without a saved column order
    When I open the Columns menu
    Then Total, Expected Total and Unexpected Total each come right before a column they total

  @run
  Scenario: The table header lists columns in the Columns menu order
    Given I open an imported run's page
    When I show every column from the Columns menu
    Then the table header lists the columns in the Columns menu order

  @run @url-params
  Scenario: A column order from the link reorders the table header and the Columns menu alike
    Given a link that reverses the default column order
    When I open that link and show every column
    Then the Columns menu lists the columns in the link's order
    And the table header lists the columns in the Columns menu order

  @needs-nok
  Scenario: Open NOK expands the result tables of the unexpected results
    Given I open a run that has unexpected results
    When I press Open NOK
    Then at least one result table is expanded
    When I press Reset
    Then no result table is expanded

  @needs-nok
  Scenario: Preview NOK expands the tree without opening result tables
    Given I open a run that has unexpected results
    When I press Preview NOK
    Then the tests with unexpected results are listed
    And no result table is expanded

  Scenario: Clicking a count badge opens that test's result table
    Given I open an imported run's page and expand the tree down to a test
    When I click a count badge of that test row
    Then that test's result table is expanded

  Scenario: The sidebar opens the log of the run
    Given I open an imported run's page
    When I follow the sidebar's Log row
    Then the log page for that run is open

  Scenario: A result row links to the log of that result
    Given I open an imported run's page with a result table expanded
    When I follow the result's Log link
    Then the log page opens focused on that result

  Scenario: The compare form rejects a value that is not a run
    Given I open an imported run's page
    When I open the compare form and submit an invalid run reference
    Then the form reports that the value is not a valid URL or run id

  @needs-report
  Scenario: The reports menu lists the configured report
    Given I open a run whose project has a report config
    When I open the reports menu
    Then the configured report is offered

  @needs-report
  Scenario: Picking a report in the sidebar opens that report
    Given I open a run whose project has a report config
    When I open the reports menu
    And I pick the configured report
    Then that report's page is open

  ###########################################
  #         Filtering the result table      #
  ###########################################

  # Inside an expanded result table every badge is a filter over that table's own
  # rows: the obtained result, its verdicts, the artifacts, the parameters and the
  # requirements. The Expected Results column looks the same and is deliberately
  # inert. The filters are column filters, kept in the compressed `columnFilters`
  # query parameter, so they have to survive a reload — and the faceted pickers
  # of the toolbar pinned above the table are the same state seen from the other
  # side. The toolbar is always shown; there is no toggle to hide it.
  #
  # Two runs are used: no fixture test reports both artifacts and requirements,
  # and the runs that report requirements are the large ones.

  @run
  Scenario: Clicking an obtained result badge filters the result table to that result
    Given I open a run with the result table of a test that reports artifacts expanded
    When I click the obtained result badge of the first row
    Then only the results of that type are listed
    And the Obtained Result filter of the toolbar reports it

  @run
  Scenario: Clicking an artifact badge narrows the result table to the results reporting it
    Given I open a run with the result table of a test that reports artifacts expanded
    When I click an artifact badge that only some of the results carry
    Then only the results carrying that artifact are listed
    And the Artifacts filter of the toolbar reports it

  @run
  Scenario: Clicking a parameter badge narrows the result table to the matching iterations
    Given I open a run with the result table of a test that reports artifacts expanded
    When I click a parameter badge that only some of the iterations carry
    Then only the iterations carrying that parameter are listed
    And the Parameters filter of the toolbar reports it

  @run
  Scenario: The filter toolbar is always shown above the result table
    Given I open a run with the result table of a test that reports artifacts expanded
    Then the filter toolbar is shown
    And no toolbar filter reports a selection

  # The selection spans tables and lives in local storage, so the button
  # counts only the rows of its own table: pressed, every one of them that
  # can be classified is selected; pressed again, every one of them is
  # dropped. A plain pass cannot be classified, so it is never picked.
  @run
  Scenario: Select All picks every listed classifiable result for classifying at once
    Given I open a run with the result table of a test that reports artifacts expanded
    When I press Select All in the toolbar
    Then every listed classifiable result is selected and the button is pressed
    When I press Select All again
    Then no listed result is selected and the button is released

  @run
  Scenario: Reset clears every result table filter
    Given I open a run with the result table of a test that reports artifacts expanded
    When I click an artifact badge that only some of the results carry
    Then only the results carrying that artifact are listed
    When I press Reset in the filter toolbar
    Then every result of that test is listed again
    And no toolbar filter reports a selection

  # `columnFilters` is compressed, so the link cannot be read — the round trip is
  # proved by reloading and finding the same rows.
  @run @url-params
  Scenario: Result table filters are recorded in the URL and survive a reload
    Given I open a run with the result table narrowed by an artifact badge
    Then the URL carries the result table column filters
    When I reload the page
    Then the result table is still narrowed the same way

  @run @needs-nok
  Scenario: Clicking a verdict badge narrows the result table to the results reporting it
    Given I open a run whose results carry both requirements and verdicts
    When I click a verdict badge that only some of the results carry
    Then only the results carrying that verdict are listed
    And the Verdicts filter of the toolbar reports it

  # Requirements are the odd one out: they are shared by every result table on the
  # page and stripped out of `columnFilters`, so this scenario keeps a single
  # table open and claims nothing about the URL.
  @run @needs-nok
  Scenario: Clicking a requirement badge narrows the result table to that requirement
    Given I open a run whose results carry both requirements and verdicts
    When I click a requirement badge that only some of the results carry
    Then only the results carrying that requirement are listed

  @run @comments
  Scenario: A run comment can be added and then removed
    Given I open an imported run's page with no comment
    When I add a comment to the run
    Then the info card shows that comment
    When I remove the run comment
    Then the info card shows no comment

  # Notes are hidden by default, so the column has to be switched on first.
  @run @comments
  Scenario: A note can be added to a test node and then removed
    Given I open an imported run's page with the Notes column shown
    When I add a note to a test node
    Then that test node shows the note
    When I delete the note
    Then that test node has no note

  @run @runs @dashboard @compromised
  Scenario: Marking a run as compromised marks it on the run, runs and dashboard pages
    Given I open a run that is not compromised
    When I mark the run as compromised
    Then the run page reports the run as compromised
    And the run's conclusion is compromised
    When I open the runs page filtered to that run
    Then the runs row reports the run as compromised
    When I open the dashboard for that run's date
    Then the dashboard row reports the run as compromised
    When I remove the compromised status from the run
    Then the run page no longer reports the run as compromised

  @run @compromised
  Scenario: The compromise form requires a comment
    Given I open a run that is not compromised
    When I submit the compromise form without a comment
    Then the form reports that a comment is required

  @run @history
  Scenario: The History link opens the history for the test path, parameters and important tags
    Given I open an imported run's page with a result table expanded
    When I follow the result's History link
    Then the history page opens filtered by that test path
    And the history query carries the result parameters and the run's important tags

  # The first column names the scenario; the second is the menu item it drives.
  @run @history @needs-nok
  Scenario Outline: The result history menu filters the history by the chosen variant
    Given I open a run with unexpected results and a result table expanded
    When I choose the given variant from the result history menu
    Then the history query carries the parameters of that variant

    Examples:
      | variant                        | menu item                         |
      | Path only                      | Test Path                         |
      | Path and verdicts              | Test Path + Verdicts              |
      | Path and parameters            | Test Path + Parameters            |
      | Path, parameters and all tags  | Test Path + Parameters + All Tags |

  @run @history
  Scenario: A prefilled history link opens the global search form with the query prefilled
    Given I open an imported run's page with a result table expanded
    When I choose a prefilled variant from the result history menu
    Then the global search form opens with that test path prefilled

  @run @history
  Scenario: The test node history link opens the history scoped to that run
    Given I open an imported run's page and expand the tree down to a test node
    When I open the history view of that test node
    Then the history query is scoped to that run and test path

  ####################################################################
  # URL parameters
  ####################################################################

  # Most of this page's state is lz-string compressed, so a link cannot be read
  # and must not be asserted as a literal — reading it would pin the encoding
  # rather than the state. What a scenario can prove is that the key is written,
  # and that opening the same link again renders the same table. See
  # RUN_URL_PARAMS in pages/run-page.ts.

  @run @url-params
  Scenario: Expanding the run tree records the compressed state in the URL
    Given I open an imported run's page
    When I expand a collapsed package of the tree
    Then the URL carries the compressed expanded state
    When I reload the page
    Then the same rows are expanded

  # A hand-built compressed value would test lz-string rather than the page, so
  # this shares the link the app itself produced — which is exactly what a user
  # who copies the address bar sends.
  @run @url-params
  Scenario: A shared run link restores the tree the sender had expanded
    Given I have expanded a package of the run tree
    When I open the link that produced in a clean session
    Then the same rows are expanded

  # Older links carry these parameters as plain JSON. They are migrated on mount
  # rather than ignored, so the link keeps working and every later write uses
  # the compressed form.
  @run @url-params
  Scenario: A plainly encoded run table state in the link is rewritten as compressed
    Given a link whose column order is plain JSON and whose global filter is not
    When I open that link
    Then the run table is rendered
    And the global filter is rewritten into the compressed form

  # `targetIterationId` is one of the two parameters here that are plain rather
  # than compressed, and the one a log's Run link emits — so it is the link most
  # often followed into this page from somewhere else.
  @run @url-params
  Scenario: A run link targeting an iteration opens that result's table
    Given a link that targets one iteration of an imported run
    When I open that link
    Then that iteration's result table is shown
    And the link still carries the targeted iteration

  # The unexpected-only expansion arrives as react-router location state, not as
  # a parameter. That is deliberate — it is a one-shot intent, not a view — and
  # this scenario is what keeps it from quietly becoming shareable.
  @run @url-params @needs-nok
  Scenario: Opening a run from a NOK counter does not record the unexpected filter in the URL
    Given the dashboard lists a run with unexpected results
    When I click the run's NOK counter
    Then the run page for that run is open
    And no unexpected filter is recorded in the URL

  ####################################################################
  # Classification
  ####################################################################

  # The classifiable run is a NOK run no other scenario asserts counts on, so
  # stamping its failures as expected disturbs nothing else. Each scenario
  # deletes the issue it created — stamps included — before it ends.

  @run @issues @issues-write @needs-nok
  Scenario: Classifying a failing result stamps it in the result table
    Given I open the result table of a failing test of the fixture run
    When I classify its first result as an expected known issue
    Then the result carries a stamp for that issue with a Known badge
    When I click the stamp's Known badge
    Then the Category filter reports the known issue category
    And the column filters are written to the URL
    When I reset the result filters
    And I pick Suppressed in the Classification filter
    Then the Classification filter reports Suppressed and the result is still listed
    When I delete the issue and come back to the result table
    Then the stamp is gone from the result

  @run @issues @needs-nok
  Scenario: The Classify drawer defaults to a new issue to investigate for future runs
    Given I open the result table of a failing test of the fixture run
    When I open the Classify drawer of its first result
    Then it proposes a new issue to investigate, marked, for this and future runs, matching every dimension
    When I drop every match dimension but the path
    Then no match dimension is on
    When I turn the Verdicts dimension back on
    Then the rule matches on the path and verdicts
    And I close the drawer

  @run @issues @needs-nok
  Scenario: The Classify drawer needs a title or an existing issue
    Given I open the Classify drawer of a failing result of the fixture run
    When I submit it without a title
    Then I am told a title is required
    When I switch to an existing issue and submit again
    Then I am told to select an issue
    And I close the drawer

  @run @issues @issues-write @needs-nok
  Scenario: A one-off classification stamps just this result
    Given I record an issue for the fixture project
    And I open the result table of a failing test of the fixture run
    When I classify its first result against that issue for this result only
    Then the result carries a stamp for that issue
    And the issues page counts one result under the issue
    And I delete the issue

  # Runs without the shared signed-in storage state.
  @run @compromised @auth
  Scenario: Marking a run as compromised while signed out asks me to sign in
    Given I am signed out and open a run that is not compromised
    When I click the mark as compromised action
    Then the sign-in dialog explains why sign-in is needed
    When I click outside the sign-in dialog
    Then the sign-in dialog closes
    And I am still on the run page

  @run @comments @auth
  Scenario: Notes cannot be added while signed out and point to signing in
    Given I am signed out and open an imported run's page with the Notes column shown
    Then adding a note is disabled with a hint to log in
    When I click it anyway
    Then I am asked to sign in to add notes
    When I close the sign-in dialog
    Then the sign-in dialog is closed
    And I am still on the run page

  @run @issues @auth @needs-nok
  Scenario: Classifying while signed out asks me to sign in
    Given I am signed out and open the result table of a failing test of the fixture run
    When I pick its first result
    Then the Classify action is disabled with a hint to log in
    And the Apply Rules action in the header is disabled with a hint to log in
    When I click the Classify action anyway
    Then I am asked to sign in to classify results
    When I close the sign-in dialog
    Then the sign-in dialog is closed
    And I am still on the run page
