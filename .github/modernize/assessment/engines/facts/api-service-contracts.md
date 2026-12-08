# API & Service Communication Contracts

The application exposes APIs through an Express API gateway and uses synchronous HTTP/REST calls between services. The inventory below groups CRUD endpoints by service; the primary sequence illustrates order creation, including customer/product validation and stock reservation.

## Service Catalog

| Service | Port | Category | Purpose |
|---|---:|---|---|
| Frontend | 8080 | Client | Serves the browser application and sends API calls to the gateway. |
| Gateway Service | 3000 | API Layer | Applies gateway-level JWT/RBAC checks and proxies requests to backend services. |
| Auth Service | 3001 | Business | Login, employee/account management, profiles, and JWT issuance. |
| Product Service | 3002 | Business | Product/category management and inventory adjustment. |
| Order Service | 3003 | Business | Order lifecycle, order details, stock coordination, and order aggregates. |
| Customer Service | 3004 | Business | Customer CRUD and store-scoped customer lookup. |
| Store Service | 3005 | Business | Store management and cached store listing. |
| Analytics Service | 3006 | Business | Revenue, product, customer, and employee analytics assembled from backend APIs. |
| AI Service | 3007 | Business | Role/scope-aware retail assistant with evidence collection, routing, grounded generation, and verification. |

Services use Node.js and Express. Auth, Product, Order, Customer, and Store use MySQL through `mysql2`; Store also uses Redis. Analytics and AI call other services over HTTP using Axios. No service-discovery component or message broker was found.

## API Endpoints Inventory

Endpoints below are listed at their gateway-facing paths. Similar CRUD actions are grouped to keep the inventory readable; payloads are ordinary JSON objects rather than named DTO classes.

| Service | Method | Path | Request Type | Response Type |
|---|---|---|---|---|
| Auth | GET | `/auth/test`, `/auth/support-contact`, `/auth/me` | No body; `/me` requires Bearer JWT | Text or JSON status/profile |
| Auth | POST | `/auth/login` | JSON `{ username, password }` | JSON token and user data |
| Auth | POST | `/auth/register` | JSON account fields; Admin JWT | JSON result |
| Auth | GET | `/auth/employees`, `/auth/employees/:employee_id` | Query/path params; Bearer JWT | JSON employee list/profile |
| Auth | PATCH | `/auth/employees/:employee_id` | JSON profile fields; Bearer JWT | JSON updated profile/result |
| Auth | GET | `/auth/staff-counts`, `/auth/stores/:store_id/staff`, `/auth/stores/:store_id/managers`, `/auth/stores/:store_id/order-creators` | Path/query params; Bearer JWT | JSON counts or lists |
| Auth | GET, PATCH | `/auth/profile` | PATCH JSON profile fields; Bearer JWT | JSON profile/result |
| Auth | PATCH | `/auth/change-password` | JSON password fields; Bearer JWT | JSON result |
| Auth | POST | `/auth/accounts` | JSON account fields; Bearer JWT | JSON result |
| Auth | PATCH, DELETE | `/auth/accounts/:account_id` | JSON account fields or path ID; Bearer JWT | JSON result |
| Store | GET | `/stores`, `/stores/:id` | Query/path params; Bearer JWT | JSON store list/detail |
| Store | POST | `/stores` | JSON store fields; Bearer JWT | JSON result |
| Store | PUT, DELETE | `/stores/:id` | JSON store fields or path ID; Bearer JWT | JSON result |
| Product | GET | `/products/categories`, `/products/:store_id/products`, `/products/:store_id/products/:id` | Path/query params; Bearer JWT | JSON categories/products |
| Product | POST | `/products/categories` | JSON category fields; Bearer JWT | JSON result |
| Product | PUT, DELETE | `/products/categories/:id` | JSON category fields or path ID; Bearer JWT | JSON result |
| Product | POST | `/products/:store_id/products` | JSON product fields; Bearer JWT | JSON result |
| Product | PUT, DELETE | `/products/:store_id/products/:id` | JSON product fields or path ID; Bearer JWT | JSON result |
| Product | PATCH | `/products/:store_id/products/:id/stock` | JSON `{ delta }`; Bearer JWT | JSON stock result |
| Customer | GET | `/customers`, `/customers/:id` | Path/query params; Bearer JWT | JSON customer list/detail |
| Customer | POST | `/customers` | JSON customer fields; Bearer JWT | JSON result |
| Customer | PUT, DELETE | `/customers/:id` | JSON customer fields or path ID; Bearer JWT | JSON result |
| Order | GET | `/orders`, `/orders/recent`, `/orders/:order_id/details`, `/orders/customers/:customer_id/history` | Path/query params; Bearer JWT | JSON order/detail/history data |
| Order | POST | `/orders` | JSON `{ customer_id, items: [{ product_id, store_id, quantity }] }`; Bearer JWT | `201` JSON with order ID, total, status |
| Order | PUT, DELETE | `/orders/:order_id` | PUT JSON order/customer/items; DELETE path ID; Bearer JWT | JSON updated/cancelled order |
| Order | PATCH | `/orders/:order_id/approve`, `/orders/:order_id/complete` | Path ID; Bearer JWT | JSON updated order |
| Order | GET | `/orders/aggregate/customer-purchases`, `/orders/aggregate/product-sales`, `/orders/aggregate/summary`, `/orders/aggregate/top-customers`, `/orders/aggregate/new-customers`, `/orders/aggregate/employee-completions`, `/orders/aggregate/employee-approvals` | Query params; Bearer JWT | JSON aggregate data |
| Analytics | GET | `/analytics/revenue`, `/analytics/revenue/daily`, `/analytics/revenue/compare` | Query params; Bearer JWT | JSON revenue data |
| Analytics | GET | `/analytics/top-products`, `/analytics/summary`, `/analytics/employee-performance`, `/analytics/top-customers` | Query params; Bearer JWT | JSON analytics data |
| AI | POST | `/ai/ask` | JSON `{ question, store_id, store_ids?, conversationHistory? }`; Admin/Manager JWT | JSON `{ answer }` |
| AI | GET | `/ai/experiment/health` | Bearer JWT | JSON readiness status |
| AI | POST | `/ai/experiment/generate` | JSON query/evidence/claim fields; Admin JWT | JSON generated answer/claims or provider error |

The gateway also exposes `GET /health`. Each backend service and the frontend expose `GET /health` directly. No OpenAPI/Swagger specification or custom metrics endpoint was found.

## Management & Observability Endpoints

| Service | Endpoint | Custom Metrics |
|---|---|---|
| Frontend | `GET /health` | None found |
| Gateway Service | `GET /health` | None found |
| Auth Service | `GET /health` | None found |
| Product Service | `GET /health` | None found |
| Order Service | `GET /health` | None found |
| Customer Service | `GET /health` | None found |
| Store Service | `GET /health` | None found |
| Analytics Service | `GET /health` | None found |
| AI Service | `GET /health`, `GET /ai/experiment/health` | Readiness JSON only; no metrics exporter found |

## DTOs & Contracts

No dedicated DTO classes or immutable request/response records were found. Controllers accept and return plain JavaScript objects; the principal contracts are:

- Order creation/update request: `customer_id` and an `items` array containing product ID, store ID, and quantity.
- Stock adjustment request: signed `delta`.
- AI question request: question text, selected store or store IDs, and optional conversation history.
- Login request: username and password; the response carries a JWT and user information.
- Responses are JSON except for the Auth test route. Service-level entity fields are documented in the data model/class diagram rather than repeated here.
- No OpenAPI/Swagger, Protocol Buffers, or GraphQL schema was found. JSON is the API serialization format.

## Communication Patterns

- **Client to gateway:** The frontend calls the gateway over HTTP. The gateway is a reverse proxy; no response aggregation was found there.
- **Gateway to services:** `http-proxy-middleware` proxies to Auth, Product, Order, Customer, Store, Analytics, and AI services using configured service URLs.
- **Service-to-service:** Synchronous REST/HTTP calls using Axios. Order Service calls Customer Service and Product Service directly. Analytics calls Order, Product, Customer, and Auth APIs as required by the report. AI calls Analytics, Order, Customer, and Store APIs as required by the query.
- **Order stock coordination:** Order Service uses a short-lived internal JWT when requesting inventory changes from Product Service. Order rows and details are transactionally written in Order DB; stock changes occur in Product Service. On failure, Order Service rolls back its database transaction and compensates already-applied stock changes.
- **Order validation response detail:** A missing customer is mapped to `404`. The current create-order controller maps a customer/store mismatch thrown as a generic error to `500`; this is the observed response contract, not the intended validation status.
- **Order lifecycle:** Admin and Manager may approve `pending_approval` orders to `pending`, and complete `pending` orders to `completed`; both actions update Order DB and write an audit log without calling Product Service. Admin and Manager may edit or cancel orders only while status is `pending` or `pending_approval`; editing adjusts stock by quantity difference, while cancelling restores stock and soft-deletes the order.
- **AI evidence sources:** Revenue, daily revenue, top products, and summary evidence use Analytics Service. Order summaries and new-customer counts use Order Service; customer lists use Customer Service; Store Service supplies store IDs for chain-wide per-store comparisons. Customer segmentation/statistics intents can use the local Mall dataset. Product Service has a product-list helper, but the current evidence collector does not call it for its normal intent branches.
- **AI access and response branches:** The gateway and AI route restrict `/ai/ask` to Admin/Manager; Staff receives `403`. Admin can request chain-wide data; Manager is constrained to the assigned store. Out-of-scope requests get policy-specific redirects, ambiguous requests return a clarification prompt, and the canonical `/ai/ask` pipeline uses deterministic grounded/Rule output when generation or verification requires fallback.
- **AI evidence and generation:** AI Service checks role/store scope, classifies the request, chooses a route, gathers evidence from services, masks evidence where required, and verifies generated claims. `RULE` produces a deterministic answer; generation/verification failures can fall back to a deterministic answer. Out-of-scope and clarification requests can return before evidence retrieval.
- **LLM providers:** The provider is configurable. The local configuration uses Ollama-compatible HTTP; Gemini and OpenAI integrations are also present. The local provider has a configurable timeout (default 60 seconds) and no retry loop was found. Gemini retries eligible failures up to four attempts with 1/2/4-second backoff. No circuit breaker was found.
- **Internal request timeouts:** Order-to-Customer/Product requests use 3 seconds. AI evidence requests use per-call timeouts, generally 5–15 seconds. Analytics requests use Axios. No shared retry/circuit-breaker policy was found for these internal calls.
- **Service discovery:** None found; services use configured URLs, with local development defaults.
- **Caching:** Store Service caches store-list results in Redis; other service caches were not identified.
- **Asynchronous messaging:** No queue or event bus found; business calls are synchronous.
- **Security:** APIs use Bearer JWT and role checks in the gateway and service middleware. Store scope is checked in service logic. TLS/HTTPS configuration was not found; local service URLs use HTTP.
- **Startup dependencies:** Auth creates/checks the default Admin before listening. Other services start independently; no orchestrated discovery/startup dependency was identified here.

## Service Technology Matrix

| Service | Web | Data Access | Discovery | Gateway | Health | Cache | Metrics |
|---|---|---|---|---|---|---|---|
| Frontend | Express | None | None | Client of gateway | `/health` | None found | None |
| Gateway | Express + proxy middleware | None | Configured URLs | Yes | `/health` | None | None |
| Auth | Express | MySQL (`mysql2`) | None | Proxied | `/health` | None found | None |
| Product | Express | MySQL (`mysql2`) | None | Proxied | `/health` | None found | None |
| Order | Express | MySQL (`mysql2`) | None | Proxied | `/health` | None found | None |
| Customer | Express | MySQL (`mysql2`) | None | Proxied | `/health` | None found | None |
| Store | Express | MySQL (`mysql2`) | None | Proxied | `/health` | Redis | None |
| Analytics | Express | HTTP clients to services | None | Proxied | `/health` | None found | None |
| AI | Express | HTTP clients to services | None | Proxied | `/health`, experiment readiness | None found | None |

## Service Communication Sequence

<!-- mermaid-checked: every participant uses `participant Id as "Label"`, no \n in aliases/messages/notes, every alt/opt/loop closed by end, no `:` inside any alias -->
```mermaid
sequenceDiagram
    participant Client as "Frontend"
    participant Gateway as "API Gateway"
    participant OrderSvc as "Order Service"
    participant CustomerSvc as "Customer Service"
    participant CustomerDB as "Customer Database"
    participant ProductSvc as "Product Service"
    participant ProductDB as "Product Database"
    participant OrderDB as "Order Database"

    Client->>Gateway: POST /orders with Bearer JWT and order items
    Gateway->>Gateway: Verify JWT and role
    alt Missing or invalid JWT
        Gateway-->>Client: 401 Unauthorized
    else Role not allowed
        Gateway-->>Client: 403 Forbidden
    else Authorized
        Gateway->>OrderSvc: Forward POST /orders
        OrderSvc->>OrderSvc: Verify JWT and role in service middleware
        OrderSvc->>OrderSvc: Validate items and store scope
        alt Invalid items
            OrderSvc-->>Gateway: 400 Bad Request
            Gateway-->>Client: Invalid order data
        else User requests an unassigned store
            OrderSvc-->>Gateway: 403 Forbidden
            Gateway-->>Client: Store access denied
        else Request is valid
            OrderSvc->>CustomerSvc: GET customer by ID with Bearer JWT
            CustomerSvc->>CustomerDB: Read customer
            CustomerDB-->>CustomerSvc: Customer record
            CustomerSvc-->>OrderSvc: Customer data and store ID
            alt Customer not found
                OrderSvc-->>Gateway: 404 Customer not found
                Gateway-->>Client: Customer not found
            else Customer exists
                OrderSvc->>OrderSvc: Compare customer store with order store
                alt Customer belongs to another store
                    OrderSvc-->>Gateway: Current handler maps generic error to 500
                    Gateway-->>Client: 500 server error
                else Customer belongs to selected store
                    loop For each item
                        OrderSvc->>ProductSvc: GET product by store and product ID
                        ProductSvc->>ProductDB: Read product and price
                        ProductDB-->>ProductSvc: Product record
                        ProductSvc-->>OrderSvc: Product data
                    end
                    alt Product lookup fails
                        OrderSvc-->>Gateway: 404 product error
                        Gateway-->>Client: Product not found
                    else All products are valid
                        OrderSvc->>OrderDB: Begin transaction and insert order and details
                        Note over OrderSvc,OrderDB: Staff order status is pending_approval; Admin or Manager status is pending
                        loop For each distinct product
                            OrderSvc->>ProductSvc: PATCH stock with negative delta and internal JWT
                            ProductSvc->>ProductDB: Lock product, validate stock, and update quantity
                            ProductDB-->>ProductSvc: Updated stock or database error
                            ProductSvc-->>OrderSvc: Stock result
                        end
                        alt Stock reservation fails
                            OrderSvc->>OrderDB: Roll back order transaction
                            opt Some stock reservations already succeeded
                                OrderSvc->>ProductSvc: PATCH positive delta to compensate reserved stock
                                ProductSvc->>ProductDB: Restore stock quantity
                                ProductDB-->>ProductSvc: Restored stock
                                ProductSvc-->>OrderSvc: Compensation result
                            end
                            OrderSvc-->>Gateway: 409 or service error
                            Gateway-->>Client: Stock reservation error
                        else All stock updates succeed
                            OrderSvc->>OrderDB: Commit transaction
                            OrderSvc-->>Gateway: 201 Created with order ID, total, and status
                            Gateway-->>Client: 201 Created with order result
                        end
                    end
                end
            end
        end
    end
```
