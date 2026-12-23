# Build plan

## Stack

| Part | Choice | Why |
|---|---|---|
| File work | Rust, `crates/core`, no UI | Every safety rule can be tested without a window |
| App shell | Tauri 2 | One codebase for three systems, small download |
| Screens | React, TypeScript, Vite | Closest match to Finder's layout and motion, good screen reader support |

Not chosen: GPUI (faster drawing, but every control is hand built and UI tests are harder) and Slint
(less flexible for this look). Known cost of Tauri: Linux uses WebKitGTK, which has drawing problems on some
NVIDIA setups.

## Packages

| Package | Why |
|---|---|
| `tauri`, `tauri-build`, `@tauri-apps/cli`, `@tauri-apps/api` | App shell and bridge to Rust |
| `tauri-plugin-opener` | Open a file in its normal app |
| `serde`, `serde_json` | Pass data to the screens, save settings |
| `trash` | Bin support on all three systems |
| `sysinfo` | Drives and free space |
| `dirs` | Desktop, Documents, Downloads and similar places |
| `image` | Small previews, so photo folders stay fast |
| `windows-sys` (Windows only) | Real size on disk, hidden flags, installed apps |
| `tempfile` (tests only) | Throwaway folders for file tests |
| `react`, `react-dom`, `@types/react`, `@types/react-dom` | Screens |
| `vite`, `@vitejs/plugin-react`, `typescript` | Build and type checks |
| `vitest`, `@playwright/test` | Unit and e2e tests |

Written by hand instead of adding a package: list virtualisation, icons, and reading Git state. Calling `git` inside
an unknown folder can run commands from that folder's config, so Kaiju reads `.git` files directly.

## Folders

    crates/core/      listing, file actions, search, space, projects
    app/              React screens
    app/src-tauri/    window and commands, kept thin
    app/e2e/          one spec per goal
    docs/             plan and test records

## How a move stays safe

1. Same drive: one rename, which either happens or does not.
2. Different drive: copy to a temporary name beside the target, flush, compare, rename into place, and only then
   remove the original.
3. An existing file is never replaced unless the user chose Replace, and the old one goes to the bin first.

## Build order

1. Workspace, checks on all three systems
2. Listing and huge folders (G3, G7)
3. File actions and fault tests (G5, G6)
4. Finder-like window and views (G1, G2, G4)
5. Quick look and search (G8, G9)
6. Space view and cleanup (G10, G11)
7. Project cards (G12)
8. Keyboard pass, installers, independent review (G13, G14)

Commits are small and real: one behaviour with its test each. That should reach 70 or more without filler.

## Building on this PC

Rust GNU toolchain plus portable MinGW-w64 on drive D. No Visual Studio. Tauri officially supports only the Microsoft
compiler on Windows, so release installers are built with it on GitHub Actions.
