# Kiến trúc đích và quyết định

Nền hiện tại đã đúng hướng yêu cầu (Worker, Durable Object theo phòng, D1, engine thuần, server authoritative), nên mở rộng thay vì dựng lại.

## Contract đã có (nguồn chuẩn)
- Engine: `packages/shared/src/engine.ts`
- Realtime: `packages/shared/src/protocol.ts`, `docs/IMPLEMENTATION.md`
- API và DB: `docs/API_SPEC.md`, `docs/DATABASE.md`, phần mới ở `PLATFORM_SPEC.md`
- UI: `docs/GAME-UI.md`

## Chênh so với yêu cầu, hoãn lại
pnpm, Turborepo, Hono, Tailwind, shadcn/ui, Zustand, TanStack Query, tách nhiều package, `apps/admin`.
Đổi các thứ này không thêm tính năng và đụng toàn bộ code đang chạy thật. Làm sau Phase 5 nếu chủ dự án vẫn muốn.
Playwright và ESLint thêm ở Phase 6.
