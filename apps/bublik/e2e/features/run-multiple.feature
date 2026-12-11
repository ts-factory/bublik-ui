# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2024-2026 OKTET LTD
#
# Implemented by apps/bublik/e2e/compare-multiple.spec.ts — see features/README.md.

Feature: Multiple runs

  As an engineer reviewing a campaign, I merge several runs into one tree, switch
  which run's details are shown, and preview the unexpected results across all of
  them at once.

  Background:
    Given I am signed in

  Scenario: Opening the multiple view without runs explains what is missing
    When I open the multiple page without run parameters
    Then it reports that the run ids are missing

  Scenario: The multiple view switches which run is selected
    Given the fixture manifest describes two imported runs
    When I open the multiple page for both runs
    And I select the second run
    Then the selection is recorded in the URL
    When I follow the selected run's Log link
    Then the log page is open

  @needs-nok
  Scenario: Preview NOK applies across the merged runs
    Given I open the multiple page for a run with unexpected results
    When I press Preview NOK
    Then the tests with unexpected results are listed

  # A run of a part of a suite runs the same package at another place of its
  # order than a run of the whole suite does. The rows are merged by test, not
  # by that place, or the package and its tests would get a row for each run.

  @runs
  Scenario: Runs of different parts of a suite merge into one row for each package
    Given a run of a whole suite and a run of a part of it from the fixture manifest
    When I open the multiple page for both runs
    Then each package of the suite has one row, in the order the suite runs them
    And the row of a package both runs ran counts the results of both
    When I open that package
    Then each of its tests has one row

  # The tests a suite runs itself are at another place of a run of a part of
  # it too: the epilogue comes after fewer tests than in a run of the whole
  # suite. The prologue, always first, was one row whatever the rows were
  # merged by, while the epilogue got a row for each run.

  @runs
  Scenario: Runs of different parts of a suite merge the suite's own epilogue into one row
    Given a run of a whole suite and a run of a part of it, both ending with a test of the suite itself
    When I open the multiple page for both runs
    Then the suite has the rows of the run of the whole of it, in its order
    And the row of each of the suite's own tests counts the results of both runs

  ####################################################################
  # Classifying across the merged runs
  ####################################################################

  # Each scenario files an issue of its own and deletes it as its last step.

  @issues @needs-nok
  Scenario: Results and runs selections stack in one dock
    Given the multiple page for two runs, with both runs selected
    When I pick a failing result of one of them
    Then the results selection is stacked above the runs selection in the dock
    When I open the runs selection
    Then only the runs selection is open
    When I open the results selection
    Then only the results selection is open

  @issues @issues-write @needs-nok
  Scenario: Results picked in one of the merged runs classify in bulk as on the run page
    Given I pick a failing result of one run on the multiple page of two runs
    When I classify the selection under a new issue
    Then the picked result carries a single stamp of the issue
    And I delete the issue

  @issues @issues-write @needs-nok
  Scenario: Results picked across the merged runs classify under one issue
    Given I pick a failing result of each of two runs on the multiple page for both runs
    Then the selection says it spans both runs
    When I open Classify on the selection
    Then the drawer says how many results and runs it classifies
    And it lists a rule of its own for each of the two results
    When I classify them under a new issue
    Then each picked result carries a single stamp of the issue
    And I delete the issue

  ####################################################################
  # URL parameters
  ####################################################################

  # `runIds` repeats its key rather than joining the ids, and `selected` is
  # resolved rather than written when a link omits it — so the rendered state
  # and the URL disagree on purpose, and both halves need pinning.

  @runs @url-params
  Scenario: A multiple-runs link restores every run it pins and the one it selected
    Given a link that pins two runs and selects the second
    When I open that link
    Then the merged tree of both runs is shown
    And the link still repeats both run ids and names the selection

  @runs @url-params
  Scenario: The multiple view falls back to the first run when the link names no selection
    Given a link that pins two runs without naming a selection
    When I open that link
    Then the merged tree of both runs is shown
    And no selection is written to the URL
    When I select the second run
    Then the selection is recorded in the URL
    And both run ids are still pinned

