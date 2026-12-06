// Builds ../src/modelx_dependency_viewer/static/viewer.js and ../src/modelx_dependency_viewer/static/viewer.css from src/
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import * as esbuild from "esbuild"

await esbuild.build({
  entryPoints: ["src/index.tsx"],
  outfile: "../src/modelx_dependency_viewer/static/viewer.js",
  bundle: true,
  format: "esm",
  minify: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
})

const css = "../src/modelx_dependency_viewer/static/viewer.css"
execFileSync(
  process.execPath,
  ["node_modules/@tailwindcss/cli/dist/index.mjs", "-i", "src/styles.css", "-o", css, "--minify"],
  { stdio: ["ignore", "ignore", "inherit"] },
)

// marimo draws widgets in a shadow root, where CSS @property rules are ignored,
// so give Tailwind's variables their starting values explicitly.
const built = readFileSync(css, "utf8")
const defaults = [...built.matchAll(/@property (--[\w-]+)\{([^}]*)\}/g)]
  .map(([, name, body]) => [name, /initial-value:([^;]+)/.exec(body)?.[1]])
  .filter(([, value]) => value !== undefined)
  .map(([name, value]) => `${name}:${value}`)
writeFileSync(css, `${built}\n@layer theme{.mx-root,.mx-root *,.mx-root ::before,.mx-root ::after{${defaults.join(";")}}}\n`)
console.log("built", css, `(${defaults.length} variable defaults)`)
