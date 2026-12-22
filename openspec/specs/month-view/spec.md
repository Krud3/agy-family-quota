# month-view Specification

## Purpose

Shows how a month went: who used the quota, the points gifted, how often it ran out, and whether the plan is the right size.

## Requirements

### Requirement: Choosing the month

The month view SHALL open on the newest month with data and let the member move between the ones that have it.

#### Scenario: The month under way

- **WHEN** the newest month with data is December 2026, and in Bogotá it is still December
- **THEN** the view opens on it, titled "December so far"

#### Scenario: A finished month

- **WHEN** the member goes back to November 2026
- **THEN** it is titled "November 2026"

#### Scenario: The first and the last month

- **WHEN** no earlier month has data, or no later one
- **THEN** the button to go there is disabled

#### Scenario: No month yet

- **WHEN** no month has data
- **THEN** the view says that nobody has used the quota yet

### Requirement: The verdict and its reason

The view SHALL show the verdict the database gives for the month, with the reason from that month's weeks.

#### Scenario: Move up

- **WHEN** the verdict is `move_up` and Gemini ran out in 2 of the month's 4 weeks
- **THEN** it says a bigger plan would fit better, because Gemini ran out in 2 of the 4 weeks that ended

#### Scenario: Stay

- **WHEN** the verdict is `stay`
- **THEN** it says the plan is the right size, and in how many weeks the group that ran out most did

#### Scenario: Move down

- **WHEN** the verdict is `move_down`
- **THEN** it says a smaller plan would be enough, because no week used more than 20%

#### Scenario: Too early

- **WHEN** the verdict is `not_enough_data`
- **THEN** it says it's too early to tell, because it takes two finished weeks of a group

### Requirement: Who used, gave and received

The view SHALL rank the active members by their part of the month's use, and show the points each gave and received.

#### Scenario: The ranking

- **WHEN** the members used 44%, 29%, 19% and 8% of the month's cost
- **THEN** they are listed in that order, with the first marked as the one who used the most and the last as the least

#### Scenario: Nobody stands out

- **WHEN** there is one member, or all used the same
- **THEN** nobody is marked

#### Scenario: Points gifted

- **WHEN** a member gave 5 points in the month and received none
- **THEN** the table shows 5 and 0 for them

### Requirement: Weeks that ran out

The view SHALL show, for each group, how many of the weeks that ended in the month ran out.

#### Scenario: One of three

- **WHEN** Gemini ran out in one of the month's three finished weeks
- **THEN** it shows "1 of 3"

#### Scenario: No finished week

- **WHEN** a group had no week end in the month
- **THEN** it shows "0 of 0"
