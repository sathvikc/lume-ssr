# Design notes

Lume SSR is an independent renderer. It takes a JavaScript value or component and returns HTML, a Web Stream, or a Fetch Response. JSX is optional. No routing, client runtime, database layer, or Lume.js dependency is required.

## Read first

- [Architecture](../ARCHITECTURE.md): how the current renderer is put together.
- [Security](../../SECURITY.md): what the renderer escapes and what the application must validate.
- [Standalone direction and decision log](EVOLUTION.md): what changed, why, and the evidence for each decision.
- [Version evidence](../../evidence/releases/README.md): review one checkpoint at a time, including decisions and rejected alternatives.

## Earlier proposals

These files record the discussions that led to the current direction. They are not setup instructions. Some describe old benchmark targets, planned packages, proposed APIs that were never shipped, or a tighter connection to Lume.js than the current renderer needs.

| Note | Subject |
| --- | --- |
| [Vision](VISION.md) | Relationship between the Lume projects. |
| [Design decisions](DESIGN_DECISIONS.md) | Early API and security choices. |
| [Core philosophy](CORE_PHILOSOPHY.md) | HTML and JavaScript as the common interface. |
| [Architecture](ARCHITECTURE.md) | Early component and rendering patterns. |
| [Modular architecture](MODULAR_ARCHITECTURE.md) | Proposed optional addons. |
| [Reframed verdict](REFRAMED_VERDICT.md) | Early evaluation and proposed scope. |
| [Growth strategy](GROWTH_STRATEGY.md) | Ideas for adoption and demonstrations. |
