# Dependency viewer front end

React, Tailwind CSS and [shadcn/ui](https://ui.shadcn.com) components, bundled into

- `../src/modelx_dependency_viewer/static/viewer.js`
- `../src/modelx_dependency_viewer/static/viewer.css`

DO NOT EDIT THESE TWO FILES BY HAND.

Using the widget needs only Python. Node.js is needed only to change the interface:

```powershell
npm install
npm run build
npm run typecheck
```

Restart the marimo server after a build so that it reads the new files.

Local changes to the shadcn components, to keep if they are regenerated:

- `popover.tsx` renders into the widget itself (`src/lib/portal.ts`), because marimo
  draws widgets in a shadow root.
- Imports of `cn` point to `@/lib/utils`.
