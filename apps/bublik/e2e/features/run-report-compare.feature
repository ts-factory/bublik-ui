# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: 2026 OKTET LTD
#
# Implemented by apps/bublik/e2e/run-report-compare.spec.ts — see features/README.md.

Feature: Run report comparison

  As an engineer checking a new build, I open a run's report against the
  report of an earlier run and expect to see at a glance what changed, how
  much and where, with the URL describing the comparison so that I can share
  it.

  Background:
    Given I am signed in

  @report @needs-report
  Scenario: A report opened with a base run compares the two runs
    Given two runs of a project have results for the same report config
    When I open the later run's report with the earlier run as its base
    Then the comparison names both runs
    And every test block of the comparison is on the page

  @report @needs-report
  Scenario: The comparison tells which tags differ between the two runs
    Given the tags of the two compared runs are known
    When I open the comparison
    Then every tag with another value in each run is shown once
    And the tags only one run has are marked with that run
    And the tags that are the same in both runs can be listed

  @report @needs-report
  Scenario: The comparison marks the records that changed by the threshold or more
    Given the comparison payload tells how much every record changed
    When I open the comparison
    Then the change map has a cell for every record
    And the cells of the records that changed are the marked ones

  @report @needs-report @url-params
  Scenario: The change threshold is recorded in the URL and survives a reload
    Given I open the comparison
    When I raise the threshold to ten percent
    Then the URL records the threshold
    When I reload the page
    Then the threshold is still ten percent

  @report @needs-report @url-params
  Scenario: Showing differences only hides the records that are the same in both runs
    Given the comparison payload tells which records differ
    When I ask for the differences only
    Then the URL records the filter
    And only the records that differ are listed

  @report @needs-report @url-params
  Scenario: Swapping the compared runs counts the changes the other way round
    Given I open the comparison
    And I raise the threshold to ten percent
    When I swap the runs
    Then the report of the earlier run is compared with the later one
    And the threshold is still ten percent

  @report @needs-report @url-params
  Scenario: Stopping the comparison returns to the report of the run
    Given I open the comparison
    When I stop comparing
    Then the report of the later run is shown alone

  @report @needs-report @url-params
  Scenario: The Compare button of a report opens its comparison with the chosen run
    Given I open the report of the later run
    When I choose the earlier run in the Compare popover
    Then the comparison of the two runs is open

  @report @needs-report @url-params
  Scenario: A report link pasted into the Compare popover is compared with
    Given I open the report of the later run
    When I paste the link to the report of the earlier run into the Compare popover
    And I choose the run it leads to
    Then the comparison of the two runs is open

  @report @needs-report
  Scenario: The Compare popover says when a pasted link cannot be compared with
    Given I open the report of the later run
    When I paste a link that leads to no run into the Compare popover
    Then the popover says no run was found in the link
    When I paste the link to the open report itself
    Then the popover says that is the report I have open

  @report @needs-report @url-params
  Scenario: Charts of a comparison are stacked into one chart
    Given I open the comparison
    When I add two records to the stacked selection
    Then the URL lists both records as selected
    And the page reports two charts selected
    When I open the stacked drawer
    Then the stacked chart is shown and the URL records the open drawer
    When I reload the page
    Then the stacked chart is shown again with the same selection
    And the stacked chart can show the change instead of the values

  @report @needs-report
  Scenario: The chart and the table of a compared record point at the same value
    Given I open the comparison
    When I point at a value in the table of a record
    Then the chart of the record shows the tooltip of that value
    When I point at the chart of the record
    Then the table marks the row the chart points at
