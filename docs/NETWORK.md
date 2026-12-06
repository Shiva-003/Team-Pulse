# Network architecture

The editable diagram is [`network-architecture.drawio`](network-architecture.drawio) (two pages: **AWS network** and
**Local Docker**). Open it at https://app.diagrams.net (File > Open from > Device) or in the draw.io desktop app, and
use File > Export as to get a PNG, SVG or PDF.

## AWS (target deployment, region `ap-south-1`)

![AWS Event Architecture](network-diagrams/01-AWS-Event-Architecture.svg)

### How a request travels

| Step | From | To | Protocol and rule |
|---|---|---|---|
| 1 | Browser | CloudFront | HTTPS. One origin for pages and API, so no CORS and the refresh cookie stays first-party. |
| 2 | CloudFront | S3 | `/*` pages and assets, private bucket, access only through the CloudFront origin access control. |
| 3 | CloudFront | ALB | `/api/*` over HTTP, with the secret header `X-Origin-Verify`. The ALB only accepts CloudFront's address range (managed prefix list) **and** that header. |
| 4 | ALB | ECS service | Path rules below. Anything else, including `/internal/*`, gets a fixed 403 from the ALB. |
| 5 | ECS service | RDS | PostgreSQL 5432, only from `app-sg`, into the data subnets (no internet route). |
| 6 | Service | Service | Direct call: `event-tracking` to `habit-service` by DNS name `habit-service.teampulse.local:4002`. |
| 7 | Service | EventBridge | `PutEvents` from `challenge` and `event-tracking` (through the NAT gateway). |
| 8 | EventBridge | Lambda `event-router` | Rule. The Lambda runs inside the VPC and posts to `http://<service>.teampulse.local:<port>/internal/events` with `x-internal-key`. |

### ALB path routing

| Path | Service | Port |
|---|---|---|
| `/api/auth*`, `/api/users*`, `/api/teams*` | identity-service | 4001 |
| `/api/habits*`, `/api/goals*` | habit-service | 4002 |
| `/api/challenges*` | challenge-service | 4003 |
| `/api/events*`, `/api/streaks*` | event-tracking-service | 4004 |
| `/api/insights*` | insight-service | 4005 |
| `/api/notifications*` | notification-service | 4006 |
| `/api/recommendations*` | **recommendation-service** | 4007 |

### Security groups and subnets

| Group or subnet | Allows in | Why |
|---|---|---|
| `alb-sg` | TCP 80 from the CloudFront origin-facing prefix list | Only CloudFront reaches the load balancer |
| `app-sg` | TCP 4001-4007 from `alb-sg`, from itself and from `lambda-sg` | ALB to services, service to service, Lambda to services |
| `lambda-sg` | nothing | Lambdas only call out |
| `db-sg` | TCP 5432 from `app-sg` (and `admin-sg` for one-time setup) | Only services reach the database |
| Data subnets | NACL: 5432 from the two app subnets only | A second wall in front of RDS |
| Public subnets | ALB and NAT gateway only | No application containers are public |

All ECS tasks run in the private app subnets with **no public IP**. They reach ECR, Secrets Manager, EventBridge,
DynamoDB and CloudWatch through the NAT gateway. S3 uses a free gateway endpoint.

## Local (Docker Compose)

![Docker Compose Network](network-diagrams/02-Docker-Compose-Network.svg)

| What | Where |
|---|---|
| Web app | `http://localhost:5173` (dev) or `:4173` (preview used by the browser tests) |
| Services | `localhost:4001` to `localhost:4007`, also reachable by container name inside the network, for example `http://recommendation-service:4007` |
| Postgres | `localhost:5433` (container 5432, so it does not clash with a local Postgres) |
| DynamoDB Local | `localhost:8000` |
| Events | Plain HTTP between services instead of EventBridge and Lambda. Same event shapes, same `x-internal-key`, 3 retries, consumers ignore repeated ids. |

The same `EventPublisher` interface is used in both worlds. Setting `EVENT_TRANSPORT=eventbridge` (and
`EVENT_BUS_NAME`) switches a service from the local HTTP transport to EventBridge.
