# week-view Specification

## Purpose

Shows each member how much of the current week's quota everyone used against their share, for each quota group, as the database reports it.

## Requirements

### Requirement: The member's own use comes first

The week view SHALL open with the member's own use of Gemini and their share, and say how long ago the quota was last read.

#### Scenario: A week with use

- **WHEN** the member used 24% of the weekly limit of Gemini and their share is 25%
- **THEN** the title says "You've used 24% of Gemini, and your share is 25%"

#### Scenario: Gemini has no current week

- **WHEN** the Gemini group has no current week
- **THEN** the title is "This week"

#### Scenario: When it was read

- **WHEN** the newest reading of the quota is 12 minutes old
- **THEN** it says "Quota last read 12 minutes ago"

### Requirement: Each group shows what is left

The view SHALL show, for Gemini and for Claude and GPT, the weekly quota left for everyone, when it resets, and the shared 5-hour limit.

#### Scenario: What is left

- **WHEN** a group has 29% of its weekly limit left
- **THEN** it shows "29% left for everyone" and the reset's day and time in the device's time zone

#### Scenario: The 5-hour limit

- **WHEN** a group's 5-hour limit has 82% left
- **THEN** it shows that figure as shared by all, with the time it resets

#### Scenario: A limit with no reset time

- **WHEN** a limit has no reset time
- **THEN** its figure shows without one

#### Scenario: A group nobody has used

- **WHEN** a group was read and has no current week
- **THEN** it shows what is left and that its week starts with the first message, with no members

#### Scenario: Nothing was ever read

- **WHEN** a group has no reading at all
- **THEN** it says that no machine has reported it yet, and shows no figure

### Requirement: Each member against their share

The view SHALL show every active member's use and share as figures and as a bar with a mark at their share, with the state the database gives.

#### Scenario: The reader among the others

- **WHEN** a member reads the week
- **THEN** their own row is the one marked with "(you)"

#### Scenario: A member near their share

- **WHEN** a member's state is `near`
- **THEN** their row says "Near their share", or "Near your share" for the reader, with a triangle and an amber bar

#### Scenario: A member past their share

- **WHEN** a member's state is `reached`
- **THEN** their row says "Share used up", with a circle and a red bar

#### Scenario: Gifts in the week

- **WHEN** a member received 5 points this week and gave 2
- **THEN** their row says "Received 5 points" and "Gave 2 points"

#### Scenario: Reading a bar without seeing it

- **WHEN** a screen reader reaches a member's bar
- **THEN** it announces their name, use and share

#### Scenario: Shares larger than the scale

- **WHEN** a member's share or use is over 40%, as in a family of one
- **THEN** the group's bars share a scale in which the largest fits whole
