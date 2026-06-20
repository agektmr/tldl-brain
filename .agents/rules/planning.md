---
trigger: always_on
---

# Planning & Documentation

Before starting any implementation, agents must create a comprehensive plan and store it in the `/devdocs/` directory. This ensures alignment and provides a technical roadmap.

## 1. Required Documents

1. **PRD (Product Requirements Document):** Defines the "what" and "why" — goals, user stories, and success criteria.
2. **PDD (Product Design Document):** Defines the "how" from a user perspective — UI/UX flows, interactions, and visual design.
3. **Architecture Design:** Defines the technical structure — data models, API schemas, component hierarchy, and system integrations.

---

# Steering & Logging

To maintain continuity and allow agents to track progress across sessions, we use a common steering practice:

## 1. Directory Structure
All session logs and progress notes are stored in the `/.steering/` directory.

## 2. Naming Convention
Create a directory named using the format: `[YYYY-MM-DD] - [Task name]`. Add files `requirement.md`, `design.md` and `tasklist.md` to maintain the project.

## 3. Content Requirements
Each log should include:
- **Session Objective:** What the agent is trying to achieve.
- **Actions Taken:** A summary of files created, modified, or deleted.
- **Current State:** What is finished and what is pending.
- **Next Steps:** Recommendations for the next agent or session.

> **CRITICAL:** Do NOT skip creating this file. It is the only way to maintain context between sessions.
