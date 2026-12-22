# warning-display Specification

## Purpose

Shows a member, inside Antigravity, the warnings the database gave this machine about their share and the family's quota.

## Requirements

### Requirement: A warning is shown once, on the next turn

A warning the database answered with SHALL be shown the next time the agent is about to call the model in a conversation of the member, and never again.

#### Scenario: The next turn

- **WHEN** a report was answered with a warning and the member sends another message
- **THEN** the warning is shown before the reply

#### Scenario: Already shown

- **WHEN** a warning was shown and the member sends another message
- **THEN** it isn't shown again

#### Scenario: Several warnings

- **WHEN** two warnings are waiting
- **THEN** both are shown together

#### Scenario: Two conversations at once

- **WHEN** two conversations are about to call the model at the same moment and one warning is waiting
- **THEN** only one of them shows it

#### Scenario: The same answer twice

- **WHEN** a report is sent twice and both answers carry the same warning
- **THEN** it is shown once

### Requirement: A warning waits for someone who can read it

A warning SHALL stay waiting while the agent runs in print mode or is a subagent.

#### Scenario: Print mode

- **WHEN** a warning is waiting and the agent runs under `agy -p`
- **THEN** nothing is shown and the warning keeps waiting

#### Scenario: A subagent

- **WHEN** a warning is waiting and a subagent is about to call the model
- **THEN** nothing is shown and the warning keeps waiting

#### Scenario: The mode can't be told

- **WHEN** a warning is waiting and the hook can't find out how the agent was started
- **THEN** the warning is shown

### Requirement: A warning of a past week isn't shown

A warning SHALL be dropped once the week it is about has ended.

#### Scenario: The week ended before the next turn

- **WHEN** a warning is waiting and its group's week has ended
- **THEN** nothing is shown and the warning is dropped

### Requirement: A warning says what happened

A warning SHALL name the model group and carry its figures as whole percentages, rounded down.

#### Scenario: Near the share

- **WHEN** the 80% warning for the Gemini group carries 21.4% used and a 25% share
- **THEN** it reads `agy-family-quota: you have passed 80% of your Gemini share this week: 21% used of your 25%.`

#### Scenario: Share used up

- **WHEN** the 100% warning for the Claude and GPT group carries 26% used and a 25% share
- **THEN** it reads `agy-family-quota: you have used up your Claude and GPT share this week: 26% used of your 25%.`

#### Scenario: The family is running out

- **WHEN** the family's warning for the Gemini group carries 14.9% remaining
- **THEN** it reads `agy-family-quota: the family has 14% of this week's Gemini quota left.`
