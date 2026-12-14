# ER図

```mermaid
erDiagram
  users {
    text id PK
    text name
  }
  orders {
    text id PK
    text user_id FK
    integer total
    timestamp created_at
  }
  payments {
    text id PK
    text order_id FK
    text status "pending | paid | failed"
    timestamp paid_at
  }
  users ||--o{ orders : places
  orders ||--o| payments : has
```
