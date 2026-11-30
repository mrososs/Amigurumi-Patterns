# Contract changelog

Newest first. Every change to `packages/contracts` or `packages/article-schema` after the baseline is recorded here
(see the contract change protocol in FRONTEND-BACKEND-BOUNDARIES.md).

| Date       | Change                                                                                                                                                                                                                                                           | Type                  | PR                            | Acked by                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------- | ------------------------------------- |
| 2026-12-01 | **Update 1** (additive, optional): `MediaRef.licenseStatus`, `PatternDetail.favorited`, `Category.cover`; designer and source-credit URLs restricted to http/https (tightening); `ListResult` made generic and list types exported (typing only, no wire change) | additive + tightening | contract/frontend-proposals-1 | frontend: proposing. backend: pending |
| 2026-11-30 | Baseline: users, admin users, sessions, patterns, categories, tags, article document + anchors, media, favorites, progress, highlights, sticky notes, reading preferences, reminders, notifications, analytics events, ad placements, 80 operations              | baseline              | n/a                           | n/a                                   |
