# ProjectWise CEL Tools

Edit ProjectWise CEL expressions in VS Code with:

- syntax highlighting for `.pwcel` and `.cel` files;
- document and selection formatting;
- expression minification and single-line copying;
- local diagnostics for delimiters, strings, comments, and ternary expressions;
- completion, snippets, and hover information for common contexts and functions;
- context-aware completion for ProjectWise objects and CEL here-strings passed to `Invoke-PWCelExpression` in `.ps1` files;
- configurable indentation and preferred line length.

## Installation

In VS Code, open **Extensions: Install from VSIX...** from the Command Palette and select the `.vsix` file.

## Commands

- `ProjectWise CEL: Format Document`
- `ProjectWise CEL: Format Selection`
- `ProjectWise CEL: Minify Expression`
- `ProjectWise CEL: Copy as Single Line`

## Completion

In `.ps1` files, CEL suggestions are enabled only inside a here-string assigned to a variable used by `Invoke-PWCelExpression`. The context is inferred from `-DocumentGUID` or `-CurrentVersion`. Field suggestions are collected from `-FormFields` keys and `thisForm` references in the CEL block.

In `.cel` and `.pwcel` files, set `projectwiseCel.contextProfile` to `document`, `workArea`, `version`, `contextless`, or `all` to control which context variables are suggested. Datasource-specific fields, lookups, and library expressions can only be suggested when they appear in the current document.

## Validation Scope

Diagnostics are local and syntax-focused. Function, property, signature, and context availability depends on the ProjectWise version and execution location. The extension does not infer ProjectWise compatibility from generic CEL support alone.

## Development

```bash
npm test
npm run package
```

Press `F5` in VS Code to start an Extension Development Host.
