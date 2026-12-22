# web-access Specification

## Purpose

Decides who gets into the page: members sign in with Google, and anyone else learns why they can't see the family's quota.

## Requirements

### Requirement: Signing in with Google

The page SHALL show nothing of the family until the visitor signs in, and Google SHALL be the only way it offers.

#### Scenario: A visitor who isn't signed in

- **WHEN** someone without a session opens any address of the page
- **THEN** they see the sign-in page, and none of the family's data is requested

#### Scenario: Signing in

- **WHEN** the visitor chooses "Continue with Google"
- **THEN** they are sent to Google, to come back to the page's own address

#### Scenario: Coming back as a member

- **WHEN** an active member comes back from Google
- **THEN** they see the week

#### Scenario: A sign-in that didn't finish

- **WHEN** the visitor comes back from Google with an error, such as having canceled
- **THEN** the sign-in page says that they weren't signed in and lets them try again

#### Scenario: Returning later

- **WHEN** a member with a session on that device opens the page
- **THEN** they get in without signing in again

### Requirement: Accounts outside the family

The page SHALL tell a signed-in account that belongs to no active member that it isn't in the family, naming the email used.

#### Scenario: An account the family doesn't know

- **WHEN** someone signs in with an account linked to no active member
- **THEN** they see that the account isn't in the family, with its email, and none of the views

#### Scenario: Using another account

- **WHEN** they choose to use another account
- **THEN** that session ends and Google asks them which account to use

#### Scenario: The check itself fails

- **WHEN** the page can't find out whether the account is a member, such as with no connection
- **THEN** it shows the loading error and not that the account is outside the family

### Requirement: Signing out

The page SHALL let a member sign out on that device only.

#### Scenario: Signing out from the header

- **WHEN** a member signs out
- **THEN** they see the sign-in page, and their other devices stay signed in

#### Scenario: The session ends elsewhere

- **WHEN** the session ends while the page is open, such as from another tab
- **THEN** the page shows the sign-in page and no family data
