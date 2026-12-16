# Specs

This project uses spec-driven development. No behaviour is built until a spec describes it, and a behaviour change starts as a spec change.

## Workflow

1. **Requirements** (`requirements.md`): what the system must do, as numbered requirements with acceptance criteria written as `WHEN … THE SYSTEM SHALL …`.
2. **Design** (`design.md`): how the system meets the requirements: architecture, interfaces, data flow, and the decisions behind them.
3. **Tasks** (`tasks.md`): an ordered checklist of small implementation steps. Each task names the requirement IDs it meets and the tests that prove it.
4. **Implement**: work through the tasks in order. A task is done when its tests pass. Tick the box in the same change.

Each document has a `Status` line: `Draft` → `Approved` → `Implemented`. Implementation starts only after the requirements and design are `Approved`.

When the code and the spec disagree, the spec wins until someone changes it on purpose.

## Layout

| Spec | Covers |
|---|---|
| [core/](core/) | The provider-neutral app: choosing a platform, entering credentials, the action catalog, running an action, showing results, and the provider plugin interface. |
| [providers/finix/](providers/finix/) | The Finix provider: authentication, environments, the action catalog, and error mapping. |
| [providers/mailgun/](providers/mailgun/) | The Mailgun provider: API key and regions, the action catalog, paging and error mapping. |
| [providers/shopify/](providers/shopify/) | The Shopify provider: app credentials and token exchange, the GraphQL action catalog, paging and error mapping. |

A new platform (PayPal, …) gets its own `providers/<name>/` folder with the same three files. It must not need changes to `core/`. If it does, change the core spec first.

## Requirement IDs

- `CORE-n.m`: core requirements
- `FINIX-n.m`: Finix provider requirements
- `MG-n.m`: Mailgun provider requirements
- `SHOP-n.m`: Shopify provider requirements
- `NFR-n`: non-functional requirements (in core)
