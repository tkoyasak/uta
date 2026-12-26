// Not imported from the package where it is used: a module of its own lets the build keep only the
// diff, loaded on first use, out of a package that is mostly a merge view.
export { diff, presentableDiff } from "@codemirror/merge";
