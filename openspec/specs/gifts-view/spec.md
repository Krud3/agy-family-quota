# gifts-view Specification

## Purpose

Lets a member ask another for part of their weekly share, and answer or cancel requests, from the page. The database decides what is allowed.

## Requirements

### Requirement: Requests waiting for an answer

The gifts view SHALL list the pending requests of the current weeks that the member made or was asked, with what they can do about each.

#### Scenario: A request for the member

- **WHEN** another member asks them for 5 points of a group in which they have 21 points unused
- **THEN** it shows who asks, the points, the group and those 21 points left, with "Decline" and "Give 5 points"

#### Scenario: A request the member made

- **WHEN** the member's request has no answer yet
- **THEN** it says so, with "Cancel"

#### Scenario: A request between others

- **WHEN** two other members have a request pending between them
- **THEN** it isn't listed

#### Scenario: Nothing is waiting

- **WHEN** no request is waiting
- **THEN** the view says "No requests are waiting."

### Requirement: Answering from the page

The view SHALL let the member give, decline or cancel, and then show the result.

#### Scenario: Giving

- **WHEN** the member gives the points
- **THEN** the request moves to the closed ones as accepted, and the week shows the new shares

#### Scenario: Declining

- **WHEN** the member declines
- **THEN** the request moves to the closed ones as declined

#### Scenario: Canceling

- **WHEN** the member cancels their own request
- **THEN** it moves to the closed ones as canceled

#### Scenario: The answer is refused

- **WHEN** the database refuses an answer, such as for not having that many points left
- **THEN** the reason shows next to that request, in the page's language, and the list is refreshed

#### Scenario: Two quick presses

- **WHEN** the member presses the button again before the first answer arrives
- **THEN** only one is sent

### Requirement: Closed this week

The view SHALL list the family's closed requests of the current weeks, with who gave, who asked, the points, the group and the result.

#### Scenario: Gifts between others

- **WHEN** two other members closed a request this week
- **THEN** it is listed with its result

#### Scenario: Another week's gifts

- **WHEN** a request was closed in a week that ended
- **THEN** it isn't listed

### Requirement: Asking for points

The view SHALL let the member ask another active member for 1 to 25 whole points of a group.

#### Scenario: Asking

- **WHEN** the member sends a request for 4 points of Gemini to another member
- **THEN** it appears among the ones waiting

#### Scenario: Points that aren't valid

- **WHEN** the member asks for 0, 26, 2.5 or nothing
- **THEN** the form says "Ask for 1 to 25 points." and sends nothing

#### Scenario: The request is refused

- **WHEN** the database refuses the request, such as for having one waiting with that member
- **THEN** the form shows the reason in the page's language and keeps what was typed

#### Scenario: A reason the page doesn't know

- **WHEN** a request fails for a reason the page has no text for, or with no connection
- **THEN** the form says that it couldn't be sent and to try again

#### Scenario: A family of one

- **WHEN** there is no other active member
- **THEN** the view says there is nobody to ask yet, with no form
