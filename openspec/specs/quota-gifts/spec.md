# quota-gifts Specification

## Purpose

Lets a member ask another for part of their weekly share, and lets the other decide.

## Requirements

### Requirement: Asking for a gift

The system SHALL let a member ask another active member for a whole number of percentage points, from 1 to 25, of a group's current week.

#### Scenario: A request

- **WHEN** a member asks another for 5 points of a group with a current week
- **THEN** a pending request exists and no share changes

#### Scenario: Asking oneself

- **WHEN** a member asks themselves for points
- **THEN** the request is refused

#### Scenario: Points out of range

- **WHEN** a member asks for 0 points or for 26
- **THEN** the request is refused

#### Scenario: No current week

- **WHEN** a member asks for points of a group with no current week
- **THEN** the request is refused

#### Scenario: A repeated request

- **WHEN** a member asks someone they already have a pending request with, for the same group and week
- **THEN** the request is refused

### Requirement: Answering a request

Only the member who was asked SHALL accept or decline a pending request, and only during its week.

#### Scenario: Accepting

- **WHEN** the member who was asked accepts a request for 5 points
- **THEN** 5 points move from their share to the other member's for that week

#### Scenario: Declining

- **WHEN** the member who was asked declines
- **THEN** no share changes and the request is closed

#### Scenario: Someone else answers

- **WHEN** a member who wasn't asked tries to answer
- **THEN** the request is refused

#### Scenario: Answering twice

- **WHEN** a request that was already answered is answered again
- **THEN** the second answer is refused

#### Scenario: The week is over

- **WHEN** a pending request's week has ended and it is accepted
- **THEN** it is refused

### Requirement: Nobody gives more than they have left

The system SHALL refuse to accept a request for more points than the giver has left unused of their share, also when several are accepted at once.

#### Scenario: More than what is left

- **WHEN** a member with a 25% share who used 22% accepts a request for 5 points
- **THEN** it is refused and the request stays pending

#### Scenario: Two gifts that don't both fit

- **WHEN** a member with 6 points left accepts one request for 5 points and then another for 5
- **THEN** the second is refused

### Requirement: Canceling a request

The system SHALL let the member who asked cancel their request while it is pending.

#### Scenario: Canceling

- **WHEN** the member who asked cancels a pending request
- **THEN** it can no longer be accepted

#### Scenario: Canceling an accepted gift

- **WHEN** the member who asked tries to cancel a request that was accepted
- **THEN** it is refused
