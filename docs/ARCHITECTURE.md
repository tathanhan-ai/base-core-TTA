# Architecture

Recommended flow:

```mermaid
flowchart LR
  CW["Customer Web"] --> GW["API Gateway"]
  AW["Admin Web"] --> GW
  GW --> AUTH["Auth Service"]
  GW --> USER["User Service"]
  GW --> RBAC["RBAC + Audit"]
  GW --> CAT["Catalog"]
  GW --> ORD["Order"]
  GW --> CMS["Content"]
  GW --> BOOK["Booking"]
  ORD --> INV["Inventory"]
  ORD --> PROMO["Promotion"]
  ORD --> LOYAL["Loyalty"]
  ORD --> PAY["Payment"]
  ORD --> NOTI["Notification"]
  LOYAL --> PAY
  BOOK --> NOTI
```

## Rule

Do not let services import each other's database models.

Use one of these instead:

- HTTP client
- Internal event
- Queue message
- Shared contract type only

## Practical rule for this project

Start with HTTP clients because it is simpler. Add a queue later for:

- payment success
- order delivered
- inventory low stock
- membership activated
- appointment confirmed
