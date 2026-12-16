# OctoFit Tracker architecture

OctoFit Tracker is a three-tier application for a school fitness program. The starter code includes API contracts and intentionally incomplete implementation points so you can use GitHub Copilot agent mode in a test-driven loop.

![Three-tier OctoFit architecture](../.github/images/octofit-architecture.svg)

## Tier boundaries

- **Presentation tier**: React 19, Vite, React Router, Bootstrap, and a shared API client in `octofit-tracker/frontend/src`.
- **Logic tier**: Express and TypeScript routes/services in `octofit-tracker/backend/src` expose `/api/*` behavior on port `8000`.
- **Data tier**: Mongoose models and seed data in `octofit-tracker/backend/src/models` and `src/scripts/seed.ts` persist to MongoDB on port `27017`.

## Ports and environment rules

- MongoDB: `27017`
- Express API: `8000`
- Vite frontend: `5173`
- The browser calls relative `/api` paths. Vite proxies them to `http://localhost:8000`, so the unauthenticated API port stays private in Codespaces. `VITE_API_BASE_URL` can override the base URL.

## API contract

| Capability | Method and path | Expected behavior |
| --- | --- | --- |
| Activity tracking | `GET /api/activities`, `POST /api/activities` | List and create valid activity records. POST accepts `userId`, `teamId`, `type`, and `minutes`; `userId` and `teamId` must be well-formed IDs for an existing user and team; otherwise respond with a deliberate 4xx (never a 500 from a cast error). A created activity stores the submitted `user`, `team`, `type`, and `minutes` plus computed `points` and `occurredAt`. |
| Teams | `GET /api/teams`, `POST /api/teams` | List and create teams with members. Created and listed teams keep the submitted `name` and `mascot`. Reject a team without a name with `400`. |
| Leaderboard | `GET /api/leaderboard` | Return teams ordered by the sum of their activity points, highest first. Each entry has `teamName`, `totalPoints`, and a 1-based `rank`. |
| Workout suggestions | `GET /api/workouts/suggestions/:userEmail` | Recommend workouts from recent activity patterns for the matching seeded user's email address. The first suggestion's `focus` matches that user's goal or recent activity, with a `reason` explaining why. An email with no matching user returns a deliberate 4xx (for example, `404`). |

## Implementation decisions

- Presentation tier decision: Implement route components in `octofit-tracker/frontend/src` that use the shared `api/client.ts` module for every API request. Keep rendering, loading, empty, success, and error-state behavior in React components and use React Router for the existing `/activities`, `/teams`, `/leaderboard`, and `/workouts` routes. Use Bootstrap classes for presentation without moving API or persistence logic into components.
- Logic tier decision: Implement typed Express route handlers under `/api/` and delegate validation and domain behavior to explicit functions in `octofit-tracker/backend/src/services`. Routes should translate service results or errors into JSON responses and use deliberate 4xx responses for invalid input or missing records. Do not expose MongoDB casting failures or authentication concerns.
- Data tier decision: Define required fields and relationships in Mongoose schemas in `octofit-tracker/backend/src/models`, default team membership to an empty array, and keep the shared database configuration in `octofit-tracker/backend/src/config/database.ts`. Seed stable demo users, teams, activities, and workouts with upserts, preserve unrelated records and existing sentinel data, and reconcile a seeded demo user's previous team membership.
- Activity tracking approach: Validate `userId`, `teamId`, `type`, and `minutes` before writing. Reject malformed IDs, unknown references, and invalid values with a 4xx response. Store the resolved user and team IDs, submitted type and minutes, computed positive points, and an `occurredAt` timestamp. Return the created activity and expose the same fields through the list endpoint.
- Team management approach: Validate `name` and `mascot` through the service and Mongoose model, default `members` to an empty array, and accept existing member IDs for a team creation request. Return 400 for a missing team name or another invalid team payload. Preserve submitted names and mascots in create and list responses.
- Leaderboard approach: Aggregate `Activity.points` by team, sum all points for each team, sort the results descending, and assign one-based ranks. Return `teamName`, `totalPoints`, and `rank` for every ranked team; return an empty array rather than a fabricated entry when no activities exist.
- Workout suggestions approach: Resolve a user by the URL-decoded email address. For a matching user, use recent activity types and the user's fitness goal to rank workouts whose `focus` is relevant. Make the first suggestion explain why it applies through a `reason`, such as matching a run/endurance pattern or strength goal. Return a deliberate 4xx, such as 404, for an unknown email.

### Tier responsibilities and boundaries

- **Presentation tier:** Owns routing and accessible user-visible states. It constructs requests through the shared API client, renders API data, and does not validate database IDs or query MongoDB directly.
- **Logic tier:** Owns HTTP contracts, request validation, service orchestration, business calculations, and error-to-status mapping. It calls Mongoose models through the data tier but does not own React rendering or browser state.
- **Data tier:** Owns Mongoose shape validation, relationships, persistence, aggregation inputs, and idempotent demo seeding. It does not know HTTP routes or presentation behavior.

The tiers communicate only from presentation to logic and from logic to data. The browser requests relative `/api` paths, the Vite proxy forwards them to Express on port `8000`, and Express reads MongoDB on port `27017`.

### Recommended implementation order

1. Complete the Mongoose models and idempotent seed behavior, then run the data-tier contract.
2. Implement activity validation and creation/listing services and routes, because activities supply core data for all later capabilities.
3. Implement team creation/listing so activities can resolve valid team and member references.
4. Implement leaderboard aggregation from persisted activities.
5. Implement user lookup and workout recommendation behavior.
6. Implement the frontend shared-route states and API rendering for activities, teams, leaderboard, and workouts.
7. Run backend contracts, frontend contracts, and both builds after the implementation reaches a stable state.

This order follows dependencies from data to logic to presentation and avoids validating frontend behavior before the API contract exists.

### Expected behavior and validation criteria

- **Data:** Empty user, team, activity, and workout fixtures must report Mongoose validation errors for required identity, relationship, goal, points, date, focus, duration, and difficulty fields. Team `members` must default to an array and accept ObjectIds. Seeding must be repeatable and must preserve unrelated and sentinel records while moving the Mona demo fixture between teams exactly through data reconciliation.
- **Activities:** A POST with missing fields, malformed ObjectIds, unknown references, or invalid values must return a 4xx; it must not create a record or leak a 500 cast error. A valid POST must return 201 and an activity with positive computed points and a valid timestamp. GET must list every persisted activity with the submitted and resolved fields.
- **Teams:** A POST missing `name` must return 400. A valid POST must return 201 and preserve `name`, `mascot`, and member IDs. GET must expose teams with the same stored fields.
- **Leaderboard:** The response must contain 200 and a descending team ranking based on the sum of activity points, with contiguous 1-based ranks.
- **Workout suggestions:** A known email must return 200 and place a relevant focus first, with a reason mentioning the user's goal or activity. An unknown email must return a deliberate 4xx.
- **Frontend:** Every route must remain accessible and display an immediate loading state, meaningful success data, a meaningful empty state, and an accessible alert for API failures. Workout suggestions must request `/api/workouts/suggestions/mona%40example.com`; components must use the shared API client rather than bypassing it.

### Responsibility checks

- Mongoose schema validation belongs in models; HTTP request validation belongs in services/routes.
- Activity point calculation, team leaderboard totals, and workout ranking belong in backend logic, not in React rendering.
- React components own loading and error presentation but must not contain database persistence or MongoDB assumptions.
- The implementation must preserve the existing ports and the relative `/api` proxy; it must not introduce authentication or expose the backend port publicly.

## Test plan

- Data-tier command: `npm run test:data --prefix octofit-tracker/backend`
  - Purpose: Validate Mongoose required fields, team defaults and members, seed fixtures, sentinel preservation, team reconciliation, and repeatable seeding.
  - Current failure meaning: Four model/schema checks fail while the existing seed/idempotency test passes. Implement the data contracts before service or route work.
- API command: `npm run test:api --prefix octofit-tracker/backend`
  - Purpose: Validate activity and team create/list behavior, invalid-ID and missing-reference responses, leaderboard ordering, and workout recommendations.
  - Current failure meaning: Activity/team routes currently return 501, leaderboard returns no entries, and workout suggestions use the wrong focus. Implement services and routes in the recommended dependency order.
- Frontend command: `npm test --prefix octofit-tracker/frontend`
  - Purpose: Validate route rendering, shared fetch behavior, loading, empty, success, and accessible error states for all four capabilities.
  - Current failure meaning: Fifteen tests fail because each route still renders placeholder content instead of API-backed states. Implement route components only after the backend contract is stable.
- Backend build command: `npm run build --prefix octofit-tracker/backend`
  - Purpose: Verify strict TypeScript compilation and current backend type safety. It currently passes, so later changes must preserve this baseline.
- Frontend build command: `npm run build --prefix octofit-tracker/frontend`
  - Purpose: Verify strict TypeScript compilation and a production Vite build. It currently passes, so later changes must preserve it while satisfying runtime contract tests.

Run the smallest applicable test after each implementation step, then rerun the complete backend and frontend suites and both builds before the work is considered complete.
