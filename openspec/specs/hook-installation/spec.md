# hook-installation Specification

## Purpose

Puts the hook on a member's machine, tells them whether it works, and takes it out, without touching anything else they have set up in Antigravity.

## Requirements

### Requirement: Installing connects the machine

The installer SHALL ask for the project's address, its publishable key and the device key, check them against the database, and only then add the hook.

#### Scenario: The first installation

- **WHEN** a member installs with valid data
- **THEN** Antigravity's `hooks.json` has the hook on `Stop` and `PreInvocation`

#### Scenario: The device key is wrong

- **WHEN** the database refuses the device key
- **THEN** the installer says so and changes nothing

#### Scenario: No connection

- **WHEN** the project can't be reached
- **THEN** the installer says so and changes nothing

#### Scenario: An address without encryption

- **WHEN** the address starts with `http://` and isn't this machine's own
- **THEN** the installer refuses it

#### Scenario: A secret key by mistake

- **WHEN** the member gives one of the project's secret keys as the publishable key
- **THEN** the installer refuses it and doesn't send or save it

### Requirement: The other hooks stay as they were

The installer SHALL change only its own group in `hooks.json`, and SHALL save a copy of the file before its first change.

#### Scenario: A file with other hooks

- **WHEN** `hooks.json` has groups of other tools
- **THEN** they are the same after installing

#### Scenario: There is no file

- **WHEN** the machine has no `hooks.json`
- **THEN** it is created with only this hook

#### Scenario: A file that isn't valid

- **WHEN** `hooks.json` isn't valid JSON
- **THEN** the installer says so and changes nothing

#### Scenario: The copy

- **WHEN** the installer changes an existing `hooks.json` for the first time
- **THEN** a copy with the original content is next to it

### Requirement: Installing again updates

Installing on a machine that already has the hook SHALL update it and keep the saved data the member doesn't change, the reports waiting and what was already counted.

#### Scenario: Updating

- **WHEN** a member installs again and leaves every answer empty
- **THEN** the hook is replaced by the new version and the saved data stays

#### Scenario: Installing twice

- **WHEN** the installer runs twice
- **THEN** `hooks.json` has the hook once

#### Scenario: The member had turned it off

- **WHEN** the member had set the group's `enabled` to `false` and installs again
- **THEN** it stays off

### Requirement: The hook doesn't depend on the repo

Once installed, the hook SHALL run from the member's config folder, with the full path of the Bun that installed it.

#### Scenario: The repo is gone

- **WHEN** the repo's folder is deleted or on another branch after installing
- **THEN** the hook still works

#### Scenario: A path with spaces

- **WHEN** the member's home folder has a space in its name
- **THEN** the hook's command still runs through the system's shell

### Requirement: The device key stays private

The device key SHALL be readable only by the member's user where the system has file permissions, and SHALL NOT be printed.

#### Scenario: The file's permissions

- **WHEN** the installer saves the key on Linux or macOS
- **THEN** only the member's user can read the file

#### Scenario: Typing the key

- **WHEN** the installer or its status prints anything
- **THEN** the device key isn't in it

### Requirement: The status says whether it works

The status SHALL say whether the hook is installed, when it last sent a report, how many wait or were refused, and the last error.

#### Scenario: Everything is fine

- **WHEN** the last report was sent and none waits
- **THEN** the status shows its time and that nothing is waiting

#### Scenario: Reports are waiting

- **WHEN** two reports wait because the key was refused
- **THEN** the status shows two waiting and that the key was refused

#### Scenario: Not installed

- **WHEN** the machine doesn't have the hook
- **THEN** the status says so

### Requirement: Removing leaves nothing behind

Removing SHALL take out the hook's group and the folder with its data, and nothing else.

#### Scenario: Removing next to other hooks

- **WHEN** a member removes the hook and `hooks.json` has other groups
- **THEN** only this hook's group is gone

#### Scenario: The saved data

- **WHEN** a member removes the hook
- **THEN** the device key and the reports waiting are deleted, and it says how many reports were waiting

#### Scenario: It wasn't installed

- **WHEN** a member removes the hook on a machine that doesn't have it
- **THEN** nothing changes and it says so
