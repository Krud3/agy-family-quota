# family-members Specification

## Purpose

Says who belongs to the family, what a signed-in person can see, and which devices may report usage for each member.

## Requirements

### Requirement: Members are recognized by their confirmed email

The system SHALL link a signed-in account to the member whose email matches it, ignoring letter case, only once that email is confirmed.

#### Scenario: A member signs in for the first time

- **WHEN** an account with a confirmed email matching a member's is created
- **THEN** that account acts as that member

#### Scenario: The email is not confirmed

- **WHEN** an account is created with a member's email but the email isn't confirmed
- **THEN** the account isn't linked to the member

#### Scenario: The email is confirmed later

- **WHEN** an unlinked account with a member's email confirms it
- **THEN** that account acts as that member

#### Scenario: The member is added after the account

- **WHEN** the owner adds a member whose confirmed account already exists
- **THEN** that account acts as that member

#### Scenario: The owner corrects an email

- **WHEN** the owner changes a member's email to the one of another confirmed account
- **THEN** that account acts as the member and the one linked before no longer does

### Requirement: Only active members see the family's data

The system SHALL return the family's data only to accounts linked to an active member. Every active member sees every member's use.

#### Scenario: A member reads the family's use

- **WHEN** an active member reads the week's shares
- **THEN** they get one row per active member

#### Scenario: A stranger signs in

- **WHEN** an account linked to no member reads any of the family's data
- **THEN** they get no rows

#### Scenario: A request without signing in

- **WHEN** a request with no signed-in account reads any of the family's data
- **THEN** it is refused

#### Scenario: A member who left

- **WHEN** a member marked as inactive reads the family's data
- **THEN** they get no rows

### Requirement: Private details stay hidden

The system SHALL NOT let any member read another member's email or any device key hash.

#### Scenario: Reading emails

- **WHEN** a member reads the emails of the members
- **THEN** the request is refused

#### Scenario: Reading key hashes

- **WHEN** a member reads the key hashes of the devices
- **THEN** the request is refused

### Requirement: Data changes only through the provided operations

The system SHALL refuse any direct insert, update or delete by a signed-in or anonymous account.

#### Scenario: A member writes directly to a table

- **WHEN** a member tries to insert, update or delete a row of any table
- **THEN** the request is refused

### Requirement: Members add their own devices

The system SHALL let a member add a device with a name, and SHALL return its key only in that response, storing only a hash of it.

#### Scenario: Adding a device

- **WHEN** a member adds a device
- **THEN** they get a key that identifies that device as theirs

#### Scenario: The key is not stored

- **WHEN** a device has been added
- **THEN** its stored record holds a hash and not the key

#### Scenario: A device name that isn't valid

- **WHEN** a member adds a device with an empty name or one longer than 100 characters
- **THEN** the request is refused

#### Scenario: A stranger adds a device

- **WHEN** an account linked to no member tries to add a device
- **THEN** the request is refused

#### Scenario: The owner adds a device for a member

- **WHEN** the owner, with administrator access to the database, adds a device for a member who hasn't signed in
- **THEN** they get a key that identifies that device as that member's

#### Scenario: A member adds a device for someone else

- **WHEN** a member tries to use the owner's operation to add a device for another member
- **THEN** the request is refused

### Requirement: Members revoke their own devices

The system SHALL let a member revoke a device of their own, keeping the use it already reported.

#### Scenario: Revoking a device

- **WHEN** a member revokes their device
- **THEN** its key stops working

#### Scenario: Use reported before revoking

- **WHEN** a device that reported use is revoked
- **THEN** that use still counts for its member

#### Scenario: Revoking someone else's device

- **WHEN** a member tries to revoke another member's device
- **THEN** the request is refused
