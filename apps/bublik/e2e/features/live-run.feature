# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2024-2026 OKTET LTD
#
# Implemented by apps/bublik/e2e/live-run.spec.ts — see features/README.md.
#
# Every scenario uploads a run of its own from a +live fixture run, the way
# TE's live listener would, one byte range per step. They are skipped when
# the instance has live uploads turned off (GET /api/v2/importruns/live/).

Feature: Live run

  As an engineer watching a run that is still going, I see the run with its
  results appearing as tests finish, see which test is running in the log
  tree and on the run page, open the log of any finished test, and watch the
  running test's log as it is written.

  Background:
    Given I am signed in
    And live uploads are turned on

  @live @run
  Scenario: A live run appears as running after its first upload
    Given a live run whose first test has started
    When I open the run page
    Then the run is shown as running

  @live @run
  Scenario: Results appear on the run page as tests finish
    Given a live run whose first test has finished
    When I open the run page
    Then the first test is on the run table
    When the next test of another name finishes
    Then that test appears on the run table without a reload

  @live @run
  Scenario: The running test is marked on the run page
    Given a live run with a test running
    When I open the run page
    Then its row on the run table is marked as running

  @live @run
  Scenario: What a live run has yet to run is on the run page
    Given a live run whose first test has started
    When I open the run page
    Then a test it has yet to run is on the run table, greyed out
    When that test starts
    Then its row is that of a test that is running

  @live @log
  Scenario: What a live run has yet to run is in the log tree
    Given a live run whose first test has started
    When I open the run log
    Then the tree lists what the run has yet to run, greyed out

  @live @log
  Scenario: The running test is marked in the log tree
    Given a live run with a test running
    When I open the run log
    Then the tree marks the run as running
    When I turn on "Running" in the tree header
    Then the tree focuses that test
    And marks it as running

  @live @log
  Scenario: The log follows the running test from one test to the next
    Given a live run with a test running that has written a row
    When I open the run log
    And I turn on "Running" in the tree header
    Then the tree focuses that test
    And the live view shows that row
    When that test ends and the next one writes a row
    Then the tree focuses the next test
    And the live view shows the row of the next test

  @live @log
  Scenario: Opening another log stops following the running test
    Given a live run whose first test has finished and the next one is running
    And I follow the running test from the tree header
    When I open the log of the run from the tree header
    Then "Running" in the tree header is off
    When the running test ends and the next one starts
    Then the log still shows the log of the run

  @live @log
  Scenario: The header of a running test's log is there from its start
    Given a live run with a test running that has written a row
    When I open the log of that test
    Then the live view shows the header of the test above its rows

  @live @run
  Scenario: The marker moves to the next test when one ends
    Given a live run with a test running
    And the run page shows it as running
    When that test ends and the next one starts
    Then the next test is shown as running
    And the test that ended is no longer shown as running

  @live @log
  Scenario: A finished test's log opens while the run is still going
    Given a live run whose first test has finished and the next one is running
    When I open the log of the finished test
    Then its log page is shown with its rows

  @live @log
  Scenario: The quick rows are replaced by the proper page once it is built
    Given a live run whose first test has finished and the next one is running
    And the server is still building the finished test's log page
    When I open the log of the finished test
    Then its rows are shown from the live log meanwhile
    When the page is ready
    Then the quick rows give way to its log page

  @live @log
  Scenario: The live view appends rows as they are uploaded
    Given a live run with a test running that has written a row
    When I open the log of that test
    Then the live view shows that row
    When the test writes more rows
    Then they appear in the live view without a reload

  @live @log
  Scenario: The log stays on the test I opened when the next one starts
    Given a live run with a test running that has written a row
    And I watch that test in the live view
    When that test ends and the next one writes a row
    Then the log still shows the test I opened
    And not the row of the next test

  @live @log
  Scenario: The run log does not switch to the running test
    Given a live run with a test running that has written a row
    When I open the run log
    Then the log shows the run, not the running test live

  @live @log
  Scenario: The log tree keeps the packages I opened as the run goes on
    Given a live run with a test running
    And I have that test open in the log tree
    When that test ends and the next one starts
    Then the tree still shows that test, no longer running

  @live @log
  Scenario: A record split across two uploads shows up once, whole
    Given a live run with a test running that has written a row
    And I watch that test in the live view
    When the first part of the next row arrives
    Then the live view does not show that row yet
    When the rest of it arrives
    Then the live view shows that row exactly once

  @live @run @log
  Scenario: The final publish through the log server replaces the live run
    Given a live run of a project read from the log server, with a test running
    And I have its run page open
    When the run is uploaded to the end, published to the log server and imported from there
    Then the same run page shows the run as finished
    And the log of a test opens from the final storage
    And the run no longer answers live log requests

  @live @log
  Scenario: An interrupted run keeps its logs readable
    Given a live run whose first test has finished and the next one has written a row
    When the uploader says the run will not go on
    Then the run is marked as interrupted
    And the log of the finished test still opens
    And the log of the test that was cut short shows its rows
