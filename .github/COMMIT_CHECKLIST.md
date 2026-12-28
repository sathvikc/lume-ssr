# Before you push

- **Bug fix:** Add a failing test for the reported input. Look at nearby inputs, including a valid case and a boundary or failure. After the fix, run the same test and the full suite.
- **Public behavior:** Update the typed exports, relevant example, reference and changelog together. Show the output a caller should expect.
- **Hot path:** Compare like-for-like runs against the parent. Share slower cases as well as faster ones.
- **Docs:** Run the changed example. Check links in the packed package and [build the website at both URL bases](../site/README.md).
- **Every push:** On Node 24, run `npm ci` and `npm run validate`. No ABI, performance or accessibility claim follows from coverage alone.

Use a focused commit, for example `fix(stream): close the cursor after cancellation`. Explain a non-obvious choice in the commit body or the version’s evidence.
