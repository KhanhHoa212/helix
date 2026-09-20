# HELIX UI screen inventory

Last reviewed: 14 September 2026. Visual checks cover widths 1440, 1024, 768,
390, and 360 pixels. The complete route list and endpoint availability are in
`full-ui-route-inventory.md`.

| Screen group | Primary task | Composition | API state |
| --- | --- | --- | --- |
| Welcome and login | Understand HELIX and gain access | Editorial introduction and focused access form | Authentication connected |
| Shared account | Review identity and notifications | Settings sections and notification feed | Read-only where mutations are missing |
| Admin overview and users | Manage platform access | Dense operational overview and paginated user table | Connected |
| Admin import, settings, schedule | Understand unavailable administration capabilities | Polished unavailable states | Endpoints missing |
| Coordinator programs and courses | Maintain learning structure | Searchable, paginated operational views | Connected |
| Coordinator classes | Assign mentors and configure recurring schedules | Class workspace with separate mentor and schedule controls | Connected |
| Coordinator sessions | Manage concrete learning sessions | Filtered session list and schedule dialogs | Connected |
| Coordinator enrollment | Review enrollment | Read-only operational list | Query connected; mutations missing |
| Mentor overview and classes | Prioritize teaching work | Teaching agenda and assigned-class views | Connected |
| Mentor sessions and attendance | Run a session and record attendance | Focused session workspace | Connected |
| Mentor materials | Reuse mentor-owned resources | Searchable library, upload, attach, detach, and delete actions | Connected |
| Mentor assignments and grading | Open assignments and return results | Assignment lifecycle and submission work queue | Connected |
| Student overview and courses | Choose the next learning action | Learning overview and enrolled-course list | Connected |
| Student sessions and timetable | Prepare for scheduled learning | Upcoming list and weekly grouping of real sessions | Connected |
| Student assignments and grades | Submit work and review feedback | Focused work and returned-feedback views | Connected |
| AI practice, assessments, payments | Understand feature availability | Polished unavailable states | Endpoints missing |
| Hope School workspace | Preserve role isolation | Dedicated unavailable state | Representative workflow missing |

## Responsive rules

- Primary actions remain visible without horizontal scrolling.
- Tables can use bounded horizontal scrolling inside their own container.
- Dialogs fit the viewport and restore focus when closed.
- Touch targets are at least 44 pixels where practical.
- Visible keyboard focus and reduced-motion behavior are preserved.
