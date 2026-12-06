# ClickUp lead streams

Five independent streams. Each saves to its own ClickUp list, with its own switch in the environment variables.
Nothing is shared between them except the small ClickUp client in `web/lib/leads/clickup.js`.

| Stream | Where leads come from | List env var | Switch | Default today |
| --- | --- | --- | --- | --- |
| service | Guided form on every `/services/...` page | `CLICKUP_LIST_SERVICE` | `LEAD_DEST_SERVICE` | monday |
| contact | Guided form on `/contact` | `CLICKUP_LIST_CONTACT` | `LEAD_DEST_CONTACT` | monday |
| audit | The four free audits on `/audits` | `CLICKUP_LIST_AUDIT` (falls back to contact) | `LEAD_DEST_AUDIT` | monday |
| freeguide | `/free-guide` landing page | `CLICKUP_LIST_FREEGUIDE` | `LEAD_DEST_FREEGUIDE` | monday |
| hundred | `/100-websites` landing page | `CLICKUP_LIST_HUNDRED` | `LEAD_DEST_HUNDRED` | clickup |

Switch values: `monday`, `clickup`, or `both`. Move over one stream at a time: set it to `both`, check the leads
arrive in ClickUp, then set it to `clickup`.

## Suggested statuses

- Website enquiries (service, contact, audit): New, Contacted, Call booked, Proposal sent, Won, Lost, Not a fit
- Free guide: New, Guide sent, Engaged, Call booked, Won, Lost
- 100 websites: Requested, Contacted, Confirmed, Paid, Building, Live, Waiting list

The 100 websites counter on the page counts tasks in the status named by `CLICKUP_CONFIRMED_STATUS` (default `Confirmed`).

## Tests

`npm run test:leads` from `web/`. No network needed.
