// Project name from a working directory. Pure (no node: imports), shared by the CLI and the browser.
// "/Users/me/code/app/.claude/worktrees/x" -> "app"
export function projectName(cwd) {
  if (!cwd || typeof cwd !== "string") return null;
  let p = cwd.replace(/[\\/]+$/, "");
  const wt = p.search(/[\\/]\.(claude|codex)[\\/]worktrees[\\/]/);
  if (wt > 0) p = p.slice(0, wt);
  if (/[\\/](tmp|private[\\/]tmp|var[\\/]folders)[\\/]/.test(p + "/") && !/[\\/]\.claude[\\/]/.test(p)) return "scratch";
  const parts = p.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || null;
}
