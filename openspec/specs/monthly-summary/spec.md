# monthly-summary Specification

## Purpose

Sums up each month for the family: who used and gave the most and the least, how often the quota ran out, and whether the plan is the right size.

## Requirements

### Requirement: Use per member and month

The system SHALL give, for each month and active member, their part of the family's cost, across both groups. Months follow Bogotá time.

#### Scenario: Who used the most

- **WHEN** in a month one member's cost is 6, another's 3, another's 1 and the last one's 0
- **THEN** their parts are 60%, 30%, 10% and 0%

#### Scenario: The edge of a month

- **WHEN** a use happens on January 1 at 03:00 UTC, which is December 31 at 22:00 in Bogotá
- **THEN** it counts in December

### Requirement: Gifts per member and month

The system SHALL give the points each member gave and received through gifts accepted in the month.

#### Scenario: Points given and received

- **WHEN** a member gave 5 and 3 points in a month and received 2
- **THEN** the summary shows 8 given and 2 received

#### Scenario: Requests that weren't accepted

- **WHEN** a request was declined, canceled or left pending
- **THEN** it doesn't count

### Requirement: Weeks at the limit

The system SHALL count, for each month and group, the weeks that ended in it and those that reached the limit, meaning 1% or less was left at some point.

#### Scenario: A week that reached the limit

- **WHEN** one of a month's four finished weeks of a group went down to 1% left
- **THEN** the month shows four weeks and one at the limit

#### Scenario: A week still running

- **WHEN** a week hasn't ended
- **THEN** it isn't counted in any month

### Requirement: A verdict on the plan

The system SHALL give each month one verdict from its finished weeks in either group: `move_up`, `stay`, `move_down` or `not_enough_data`.

#### Scenario: The plan is too small

- **WHEN** two weeks of a group reached the limit in a month
- **THEN** the verdict is `move_up`

#### Scenario: The plan is too big

- **WHEN** at least two weeks ended in a month and none of either group used more than 20%
- **THEN** the verdict is `move_down`

#### Scenario: The plan fits

- **WHEN** at least two weeks of a group ended in a month, the highest used 60% and none reached the limit
- **THEN** the verdict is `stay`

#### Scenario: Too few weeks

- **WHEN** only one week of each group ended in a month
- **THEN** the verdict is `not_enough_data`
