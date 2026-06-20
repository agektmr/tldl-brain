# Requirement

Review the in-progress PRD and PDD in `devdocs/` for TLDL Brain and improve them.

User feedback: tldl-brain is forked from tldl-app, so the web server layer was
assumed and never documented. A web interface is needed regardless — add it to
the planning docs so it can be built.

## Acceptance Criteria

- PRD gains a functional requirement section for the Web Layer (API service).
- PDD documents the Web Layer: architecture diagram, route map, audio delivery
  design, and wiki rendering design.
- The design aligns with the existing `packages/server` implementation
  (Hono, JSX pages/views, passkey auth, dynamic RSS feed from Firestore).
- The Wiki bucket (`tldl-brain-wiki`) must never be publicly readable; audio is
  delivered through the server.
