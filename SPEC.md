# Kaiju: spec

A file explorer for Windows, Linux and macOS that feels like Finder, understands
code projects, and shows what is eating your disk.

**First rule:** Kaiju never loses a file. When speed and safety disagree, safety wins.

## Goals for version 1

A goal is ticked only when its check passes.

- [ ] **G1. Browse like Finder.** Sidebar, toolbar, back and forward, path bar, status bar, light and dark.
  Check: e2e `browse.spec.ts`.
- [ ] **G2. Four views.** Icons, list, columns and gallery, with sorting. Each folder remembers its view.
  Check: e2e `views.spec.ts`.
- [ ] **G3. Huge folders open at once.** 100,000 files, first rows in under 200 ms, only visible rows drawn.
  Check: Rust timing test in release mode, plus e2e `huge-folder.spec.ts`.
- [ ] **G4. Tabs and two panes.** Drag or copy files between them.
  Check: e2e `panes.spec.ts`.
- [ ] **G5. Safe file actions.** New folder, rename, copy, move, duplicate, delete to the bin, and undo.
  A name clash always asks. Check: Rust `ops` tests and e2e `file-actions.spec.ts`.
- [ ] **G6. Never lose a file.** A full disk, a locked file, a cancel or a killed process during a move leaves
  every file complete in at least one place. Check: Rust `fault` tests compare every byte.
- [ ] **G7. Awkward files work.** Long paths, accented and emoji names, shortcuts and folder links. A link is never followed
  during delete. Check: Rust `awkward` tests on all three systems.
- [ ] **G8. Quick look.** Space previews images, text, code and Markdown. Check: e2e `quick-look.spec.ts`.
- [ ] **G9. Search.** File names under the current folder, results appear as they are found, and it can be stopped.
  Check: Rust `search` tests and e2e `search.spec.ts`.
- [ ] **G10. See what takes space.** Folders and installed apps ranked by size, hidden ones included, each marked
  *safe to clear*, *your choice* or *keep*, with a plain reason. Anything unreadable is listed, not hidden.
  Check: Rust `space` tests against a known folder tree and e2e `storage.spec.ts`.
- [ ] **G11. Safe cleanup.** Only *safe to clear* items can be cleared from that view, after a confirmation, and they
  go to the bin. Rust refuses protected paths even if the screen asks. Check: Rust `cleanup` tests.
- [ ] **G12. Project cards.** Language, Git branch, changed files, last use and size; open in editor or terminal.
  Opening a folder never runs anything from it. Check: Rust `projects` tests, including a repo with a hostile Git config.
- [ ] **G13. Keyboard and screen reader.** Everything above works without a mouse, with correct roles and names.
  Check: e2e `keyboard.spec.ts`. Narrator, VoiceOver and Orca need a person; results are recorded in `docs/`.
- [ ] **G14. Three systems.** Tests pass and installers build on Windows, Linux and macOS.
  Check: GitHub Actions is green on all three.

## Error states

| Case | What the user sees |
|---|---|
| No permission | The folder opens with a message, and the way back still works |
| Drive removed or slow | The window keeps answering, and loading can be cancelled |
| File in use | Which file, and choices to retry or skip |
| Not enough space | Checked before a copy starts; nothing is half written under the final name |
| Bin not available | Delete stops and says so. It never falls back to permanent delete |

## Not in version 1

- Starting a project's dev server (it runs code from the folder, so it needs its own safety design)
- Instant whole-drive search and scan through the NTFS file table (needs administrator rights)
- Uninstalling apps, Windows Update cleanup, hibernation file
- Published speed comparison with Explorer, bulk rename, duplicate finder, 3D preview
- Cloud drives, FTP, replacing the system file manager
- Signed installers (needs paid certificates), so Windows and macOS will show a warning
