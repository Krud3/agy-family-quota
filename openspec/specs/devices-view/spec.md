# devices-view Specification

## Purpose

Lets each member create the key a machine reports with, and revoke it, without the owner or SQL.

## Requirements

### Requirement: The member's machines

The devices view SHALL list the member's own devices that aren't revoked, with the date each was added.

#### Scenario: Only their own

- **WHEN** a member opens the view and other members have devices
- **THEN** only theirs are listed

#### Scenario: Revoked devices

- **WHEN** one of their devices was revoked
- **THEN** it isn't listed

#### Scenario: No machines

- **WHEN** they have none
- **THEN** the view says no machine reports for them yet

### Requirement: Adding a machine

The view SHALL create a key for a device with a name of 1 to 100 characters, and show it only until the member says they saved it.

#### Scenario: Creating a key

- **WHEN** the member adds a machine named "Laptop, WSL"
- **THEN** the three things the installer asks for show: the address, the publishable key and the new device key

#### Scenario: Copying

- **WHEN** they choose to copy one of the three
- **THEN** it is on the clipboard and its button says so

#### Scenario: The browser refuses to copy

- **WHEN** the browser doesn't allow writing to the clipboard
- **THEN** the button doesn't say it was copied, and the text can still be selected

#### Scenario: Once saved

- **WHEN** they say they saved it
- **THEN** the key is gone from the page, and the machine is in the list

#### Scenario: The key isn't kept

- **WHEN** a key was created
- **THEN** the page doesn't store it on the device or put it in the address

#### Scenario: No name

- **WHEN** the name is empty or only spaces
- **THEN** the form asks for one and creates nothing

#### Scenario: It can't be created

- **WHEN** creating the key fails
- **THEN** the form says so and keeps the name

### Requirement: Revoking a machine

The view SHALL ask for confirmation, saying what revoking does, before it revokes a device.

#### Scenario: Asking first

- **WHEN** the member chooses to revoke a machine
- **THEN** it says that it will stop reporting and that what it reported still counts, and nothing is revoked yet

#### Scenario: Confirming

- **WHEN** they confirm
- **THEN** the device is revoked and leaves the list

#### Scenario: Changing their mind

- **WHEN** they choose to keep it
- **THEN** nothing changes

#### Scenario: It can't be revoked

- **WHEN** revoking fails
- **THEN** the machine stays in the list with the reason next to it
