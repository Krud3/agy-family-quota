# weekly-shares Specification

## Purpose

Shows each member how much of the family's weekly quota they used, against their share, for each of the two quota groups: Gemini, and Claude and GPT.

## Requirements

### Requirement: Each group has its own week

The system SHALL take a group's week as the seven days that end at the reset time last reported for it with some quota used. It SHALL NOT assume calendar weeks.

#### Scenario: A week starts

- **WHEN** a group with no current week is reported at 97% remaining, resetting on December 29 at 04:17 UTC
- **THEN** its current week runs from December 22 at 04:17 UTC to that time

#### Scenario: An unused quota

- **WHEN** a group with no current week is reported at 100% remaining
- **THEN** the group still has no current week

#### Scenario: Small differences in the reset time

- **WHEN** two reports give the same group reset times less than an hour apart
- **THEN** both belong to the same week

#### Scenario: Google resets early

- **WHEN** a group is reported with some quota used and a reset time a day later than its current week's
- **THEN** a new week becomes the current one

#### Scenario: The groups reset at different times

- **WHEN** the two groups are reported with different reset times
- **THEN** each group has its own current week

### Requirement: The family's use is split by cost

The system SHALL give each member the part of the family's used quota that matches their part of the group's cost in that week.

#### Scenario: Two members used the group

- **WHEN** the family used 40% of a group's week, and one member's cost is three times the only other one's
- **THEN** the first member used 30% of the weekly limit and the other 10%

#### Scenario: A member who used nothing

- **WHEN** a member has no use in the group's week
- **THEN** they appear with 0% used

#### Scenario: Use from the week before

- **WHEN** a member's only use happened before the current week started
- **THEN** they appear with 0% used

#### Scenario: Use reported after the fact

- **WHEN** use from inside the current week arrives late
- **THEN** it counts in the current week

#### Scenario: The quota is used but nobody reported tokens

- **WHEN** the family used part of a group's week and no member reported use
- **THEN** every member appears with 0% used and the family's use is still shown

### Requirement: The share is an equal part plus gifts

A member's share SHALL be the weekly limit divided by the number of active members, plus the points received and minus the points given that week.

#### Scenario: Four members and no gifts

- **WHEN** the family has four active members and no gifts
- **THEN** each share is 25% of the weekly limit

#### Scenario: With an accepted gift

- **WHEN** one of four members gave another 5 points this week
- **THEN** the giver's share is 20% and the receiver's is 30%

### Requirement: Each member has a state

The system SHALL mark a member as `near` from 80% of their share, as `reached` from 100%, and as `ok` below that or when they used nothing.

#### Scenario: Near the share

- **WHEN** a member with a 25% share used 20% of the weekly limit
- **THEN** their state is `near`

#### Scenario: At the share

- **WHEN** a member with a 25% share used 25% of the weekly limit
- **THEN** their state is `reached`

#### Scenario: Below both

- **WHEN** a member with a 25% share used 19% of the weekly limit
- **THEN** their state is `ok`

### Requirement: The quota is shown as reported

The system SHALL show the last reported remaining quota and reset time of each group, for the weekly and the 5-hour limits. The 5-hour limit is never split between members.

#### Scenario: The 5-hour limit

- **WHEN** a member reads the quota
- **THEN** they get the 5-hour limit's remaining quota for the whole family

#### Scenario: The reset time has passed

- **WHEN** a limit's reset time has passed with no new report
- **THEN** it is shown with 100% remaining and no reset time
