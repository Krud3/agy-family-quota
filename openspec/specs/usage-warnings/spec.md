# usage-warnings Specification

## Purpose

Tells a device, in the answer to its report, when its member nears or reaches their share or the family is running out of quota.

## Requirements

### Requirement: Warnings about the member's share

The answer to a report SHALL include a warning, for each group, when the member crosses 80% or 100% of their share.

#### Scenario: Crossing 80%

- **WHEN** a report takes a member from 70% to 85% of their share
- **THEN** the answer includes the 80% warning for that group

#### Scenario: Crossing both at once

- **WHEN** a report takes a member from 70% to 105% of their share
- **THEN** the answer includes the 100% warning and not the 80% one

#### Scenario: Below 80%

- **WHEN** a report leaves a member at 70% of their share
- **THEN** the answer includes no warning about their share

### Requirement: Warnings about the family's quota

The answer to a report SHALL include a warning when less than 15% of a group's weekly quota is left, once for each member.

#### Scenario: The family is running out

- **WHEN** a member reports and 14% of a group's weekly quota is left
- **THEN** the answer includes the family's warning for that group

#### Scenario: Another member reports afterwards

- **WHEN** a second member reports with 14% left, after the first was warned
- **THEN** the second member's answer also includes the family's warning

### Requirement: Once per crossing

A warning already given SHALL NOT be repeated while its condition lasts, on any of the member's devices. It SHALL be given again if the condition ends and is met again, or in a new week.

#### Scenario: Still above the threshold

- **WHEN** a member already warned at 80% reports again at 90%
- **THEN** the answer doesn't repeat the 80% warning

#### Scenario: From another device

- **WHEN** a member warned on one device reports from another, still above 80%
- **THEN** the answer doesn't repeat the 80% warning

#### Scenario: Crossing again after a gift

- **WHEN** a gift takes a warned member below 80%, a report confirms it, and a later one crosses 80% again
- **THEN** the later answer includes the 80% warning

#### Scenario: A new week

- **WHEN** a member warned last week crosses 80% in the new week
- **THEN** the answer includes the 80% warning

#### Scenario: The answer got lost

- **WHEN** a device repeats a report whose answer included a warning
- **THEN** the answer includes that warning again

### Requirement: The answer carries the figures

Each warning SHALL say its group, its kind, and the figures it is based on: the used part and the share, or the family's remaining quota.

#### Scenario: Figures of a share warning

- **WHEN** a member with a 25% share crosses 80% by reaching 21% of the weekly limit
- **THEN** the warning carries 21% used and a 25% share
