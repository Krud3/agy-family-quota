# page-shell Specification

## Purpose

What every view of the page shares: moving between views, the language, the light or dark look, motion, and what shows while data loads or can't be loaded.

## Requirements

### Requirement: Four views with their own address

The page SHALL give the week, gifts, month and devices views an address each, and mark the current one in its navigation.

#### Scenario: Changing view

- **WHEN** a member chooses a view in the navigation
- **THEN** that view shows, is marked as current, and has its own address

#### Scenario: Going back

- **WHEN** a member changes view and uses the browser's back button
- **THEN** the previous view shows

#### Scenario: Opening an address directly

- **WHEN** a member opens the address of the month view
- **THEN** the month view shows

#### Scenario: An address that doesn't exist

- **WHEN** a member opens an address no view has
- **THEN** the week shows

#### Scenario: Requests waiting

- **WHEN** other members' requests wait for the member's answer
- **THEN** the navigation shows how many next to Gifts, and nothing when there are none

### Requirement: Two languages

The page SHALL be in English or Spanish, dates and figures included, and remember the visitor's choice on that device.

#### Scenario: The first visit with a device in Spanish

- **WHEN** someone opens the page for the first time and their browser's first language is Spanish, of any country
- **THEN** the page is in Spanish

#### Scenario: The first visit with a device in another language

- **WHEN** someone opens the page for the first time and their browser's first language isn't Spanish
- **THEN** the page is in English

#### Scenario: Switching the language

- **WHEN** a visitor switches the language, signed in or not
- **THEN** everything on screen changes to it, without losing what they were typing

#### Scenario: Coming back after switching the language

- **WHEN** they open the page again on that device
- **THEN** it is in the language they chose

### Requirement: A light and a dark look

The page SHALL follow the device's look until the visitor switches it, and then remember their choice on that device.

#### Scenario: The first visit

- **WHEN** someone whose device is set to dark opens the page for the first time
- **THEN** the page is dark

#### Scenario: The device changes

- **WHEN** a visitor who never switched the look changes their device from dark to light
- **THEN** the page becomes light

#### Scenario: Switching the look

- **WHEN** a visitor switches the look, signed in or not
- **THEN** the page changes, and the button offers the other one

#### Scenario: Coming back after switching the look

- **WHEN** they open the page again on that device
- **THEN** it shows the look they chose from the first moment, with no flash of the other

### Requirement: Moving particles are decoration

The particles SHALL follow the pointer, stay out of the way of reading and using the page, and keep still for whoever asked their device for less motion.

#### Scenario: Less motion

- **WHEN** the device asks for reduced motion, before or after opening the page
- **THEN** the particles stay still

#### Scenario: Out of sight

- **WHEN** a field of particles isn't on screen
- **THEN** it stops drawing

#### Scenario: Assistive technology

- **WHEN** a screen reader reads the page
- **THEN** the particles aren't announced

### Requirement: Loading and failing

The page SHALL show that it is loading, and when it can't load SHALL say so and let the member try again.

#### Scenario: Loading

- **WHEN** a view's data hasn't arrived yet
- **THEN** the view shows that it is loading

#### Scenario: It can't be loaded

- **WHEN** a view's data can't be loaded
- **THEN** the view says so, and trying again loads it once the problem is gone

### Requirement: Data stays current

The page SHALL refresh the data on screen each minute while it is visible, and when it becomes visible again.

#### Scenario: Coming back to the tab

- **WHEN** a member comes back to the page's tab
- **THEN** the view refreshes without going back to its loading state

#### Scenario: A refresh fails

- **WHEN** a refresh fails with data already on screen
- **THEN** that data stays

#### Scenario: An old answer arrives late

- **WHEN** the answer to an earlier request arrives after a later one's
- **THEN** the later one's data stays
