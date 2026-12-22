# usage-reporting Specification

## Purpose

Lets a device report the tokens its member used and the quota the family has left, and makes tokens of different models comparable.

## Requirements

### Requirement: A device reports with its key

The system SHALL accept a report only with the key of a device that isn't revoked and belongs to an active member.

#### Scenario: A valid key

- **WHEN** a report arrives with a valid device key
- **THEN** its use is stored for that device

#### Scenario: An unknown key

- **WHEN** a report arrives with a key no device has
- **THEN** it is refused and nothing is stored

#### Scenario: A revoked device

- **WHEN** a report arrives with the key of a revoked device
- **THEN** it is refused and nothing is stored

#### Scenario: A device of a member who left

- **WHEN** a report arrives with the key of a device whose member is inactive
- **THEN** it is refused and nothing is stored

### Requirement: Tokens are reported per model

A report SHALL carry, for each model used, its name and its input, cached and output tokens, counted separately, and the time of use.

#### Scenario: Two models in one report

- **WHEN** a report carries tokens of two models
- **THEN** each model's tokens are stored separately

#### Scenario: Negative tokens

- **WHEN** a report carries a negative token count
- **THEN** it is refused and nothing is stored

#### Scenario: A time in the future

- **WHEN** a report's time of use is later than the server's
- **THEN** the use is stored with the server's time

### Requirement: Repeating a report changes nothing

Each report SHALL carry an identifier chosen by the device, and the system SHALL count a repeated report once.

#### Scenario: The same report arrives twice

- **WHEN** a device sends the same report again
- **THEN** its tokens count once

### Requirement: The quota is optional in a report

A report SHALL be accepted with or without the remaining quota, since only machines with `agy` can read it.

#### Scenario: A report without the quota

- **WHEN** a report carries tokens and no quota
- **THEN** its use is stored and the last known quota stays as it was

#### Scenario: A report with only the quota

- **WHEN** a report carries the quota and no tokens
- **THEN** the quota is updated

#### Scenario: An older quota arrives late

- **WHEN** a report carries a quota read before the last one known
- **THEN** the last known quota stays as it was

#### Scenario: A quota read after its reset

- **WHEN** a report carries a limit whose reset time is not after the moment it was read
- **THEN** the last known quota stays as it was, and the week that limit belongs to exists

#### Scenario: A remaining quota out of range

- **WHEN** a report says more than 100% or less than 0% remains
- **THEN** it is refused and nothing is stored

### Requirement: Tokens are weighted by price

The system SHALL compare use across models by cost, from a price per million input, cached and output tokens. A model SHALL take the price whose name is the longest start of its own.

#### Scenario: Cost of a use

- **WHEN** a model priced at 2, 0.2 and 10 is used for 1,000,000 input, 1,000,000 cached and 100,000 output tokens
- **THEN** its cost is 3.2

#### Scenario: A new variant of a known model

- **WHEN** prices exist for `gemini-` and `gemini-4-hydrogen`, and `gemini-4-hydrogen-tiered-high` is used
- **THEN** it takes the price of `gemini-4-hydrogen`

#### Scenario: An unknown model of a known family

- **WHEN** a `gemini-` model with no price of its own is used
- **THEN** it takes the general price of `gemini-` and counts in the Gemini group

#### Scenario: A model nobody priced

- **WHEN** a model matching no price is used
- **THEN** its use is stored and the model is listed as having no price

#### Scenario: A price is corrected

- **WHEN** the owner changes a price
- **THEN** use already reported takes the new price
