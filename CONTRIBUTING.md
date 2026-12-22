# Contributing to SheetEase

Thanks for helping. SheetEase is a free, local-first Excel productivity app; please keep changes in that spirit: nothing that needs a paid service, and nothing that sends a person's workbooks, photos or typed text anywhere without them asking.

## Set up

See the Quick start in `README.md` (Node.js 22, npm 10+). Local secrets go in `server/.dev.vars`, copied from `server/.dev.vars.example`. Never commit that file.

## Before you open a pull request

```bash
npm run typecheck && npm run lint && npm test
npm --prefix server test                # needs `wrangler dev` running
npm run ai:eval                         # if you touched src/ai
```

Browser tests are listed in `docs/TESTING.md`. Check the screens you changed at 320, 360, 768 and 1366 px.

## Rules of the road

- Strict TypeScript. No `any` unless there is no other way.
- Don't edit `src/components/liquid-glass/` (vendored, MIT). Wrap it instead.
- Every new user-facing string should be easy to translate (English, Kannada, Hindi).
- The AI assistant may only use actions in `src/ai/actions.ts`. Adding an action means adding its parameters, a preview, an undo path, dataset templates and tests.
- Don't tune the AI on `challengeSet3` in `src/ai/challenge.ts`. It is the frozen honest score.
- Unfinished features go behind a feature switch.
- Security problems: see `SECURITY.md`, not a public issue.
