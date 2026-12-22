# usage-collection Specification

## Purpose

Counts the tokens a machine uses in Antigravity and gets them to the family's database, without slowing the agent and without anything private leaving the machine.

## Requirements

### Requirement: Every new model reply is counted once

When an agent finishes, the hook SHALL count the tokens of each model reply not counted before, in every conversation of that Antigravity installation.

#### Scenario: Two turns of one conversation

- **WHEN** an agent finishes a second turn in a conversation whose first turn was already counted
- **THEN** only the second turn's replies are counted

#### Scenario: A subagent's conversation

- **WHEN** an agent finishes after launching a subagent that has a conversation of its own
- **THEN** the subagent's replies are counted too

#### Scenario: An interrupted session

- **WHEN** a session ended without running the hook, and an agent finishes later in another conversation
- **THEN** the interrupted session's replies are counted

#### Scenario: Two agents finish at once

- **WHEN** two agents finish at the same moment
- **THEN** each reply is counted once

#### Scenario: A conversation goes back

- **WHEN** a conversation is rewound to an earlier step and goes on from there
- **THEN** the replies after the rewind are counted

#### Scenario: A line still being written

- **WHEN** a transcript ends in an incomplete line
- **THEN** that line is left for the next time and the ones before it are counted

### Requirement: Counting starts at the installation

The hook SHALL count only replies made since it was first installed on the machine.

#### Scenario: An old conversation goes on

- **WHEN** a conversation from before the installation gets a new reply
- **THEN** only the new reply is counted

### Requirement: Tokens are sent per model and hour

A report SHALL add up the tokens of each model within each hour, with input, cached and output tokens apart, and carry the time of the last reply added.

#### Scenario: Several replies of a model

- **WHEN** a model gave three replies in one hour
- **THEN** the report has one entry for it with their sum and the time of the third

#### Scenario: Two models

- **WHEN** a turn used two models
- **THEN** the report has one entry for each

#### Scenario: More entries than a report allows

- **WHEN** there are more than 50 entries to send
- **THEN** they are split into reports of at most 50

### Requirement: The quota goes with the report

A report SHALL carry the weekly and 5-hour limits of both model groups as `agy` gives them, when the machine has `agy`.

#### Scenario: A machine with agy

- **WHEN** `agy` answers with the quota
- **THEN** the report carries each limit's group, window, remaining part and reset time

#### Scenario: A machine without agy

- **WHEN** the machine has no `agy`
- **THEN** the tokens are reported without the quota

#### Scenario: agy fails or takes too long

- **WHEN** `agy` fails, answers something else or takes more than 20 seconds
- **THEN** the tokens are reported without the quota

#### Scenario: A limit nobody has used

- **WHEN** a limit comes without a reset time
- **THEN** it is reported without one

#### Scenario: A limit with nothing left

- **WHEN** a limit comes with a reset time and no remaining amount of any kind
- **THEN** it is reported as 0 remaining

### Requirement: Nothing is lost when a report can't be sent

A report that couldn't be sent SHALL stay on the machine, with the same identifier, and be sent again the next time an agent finishes.

#### Scenario: No connection

- **WHEN** there is no connection and an agent finishes, and later one finishes with connection
- **THEN** both reports are sent, the older one first

#### Scenario: The answer got lost

- **WHEN** the database stored a report but its answer didn't arrive
- **THEN** the report is sent again with the same identifier

#### Scenario: The key is refused

- **WHEN** the database refuses the device key
- **THEN** the report stays on the machine

#### Scenario: The report is refused as invalid

- **WHEN** the database refuses a report because of its content
- **THEN** it is set aside, and the ones after it are sent

### Requirement: Only usage leaves the machine

A report SHALL carry only its identifier, the models, the times, the token counts and the quota. The device key SHALL be sent only to the configured project.

#### Scenario: A conversation with private content

- **WHEN** a transcript has prompts, replies, file paths and tool calls
- **THEN** none of them appears in what is sent

#### Scenario: The server redirects

- **WHEN** the project's address answers with a redirect
- **THEN** the report isn't sent to the other address

### Requirement: The agent never waits nor fails

The hook SHALL let the agent go on without waiting for `agy` or the network, and SHALL NOT make a turn fail.

#### Scenario: A slow connection

- **WHEN** an agent finishes and the database takes 10 seconds to answer
- **THEN** the hook answers Antigravity within 1 second

#### Scenario: Something unexpected

- **WHEN** the hook gets input it doesn't understand, or its own data is damaged
- **THEN** it exits with code 0 and an answer that lets the agent go on

#### Scenario: A project with its own Bun settings

- **WHEN** the hook runs in a folder whose `bunfig.toml` loads a script and whose `.env` sets variables
- **THEN** neither affects it
