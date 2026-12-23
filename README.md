# Kaiju

A file explorer for Windows, Linux and macOS, written in Rust. It feels like Finder, understands code projects,
and shows what is eating your disk.

![A folder in icon view with the details panel open](docs/images/files.png)

## What it does

- **Four views:** icons, list, columns and gallery. Each folder remembers its own.
- **Tabs and two panes,** with drag and drop between them.
- **Quick look:** press Space to see a photo, text, code or Markdown.
- **Search that says where:** each result shows its folder below its name.
- **What takes space:** folders and apps by size, hidden data included, marked safe to clear, your choice or keep.
- **Projects:** language, Git branch, edited files and size, and one click to your editor or terminal.
- **Five themes,** and real icons for your apps.
- **Careful with files:** deleting goes to the bin, a name clash always asks, and moves can be undone.

| Search | Apps |
|---|---|
| ![Search results with their locations](docs/images/search.png) | ![Apps by size with their hidden data](docs/images/apps.png) |

**Status:** version 0.1. [SPEC.md](SPEC.md) shows each goal and how it is checked.

## Download

Get it for Windows, macOS or Linux from the [latest release](https://github.com/Tanveer-rajpurohit/kaiju/releases/latest).
The app is not signed yet, so your system will warn you the first time. The release page says what to do.

## Build it yourself

You need Rust, Node 22 and pnpm.

    cd app
    pnpm install
    pnpm tauri build

The app is then in `target/release`, and the installer in `target/release/bundle`.

## Read more

- [SPEC.md](SPEC.md): the goals and how each one is checked
- [docs/PLAN.md](docs/PLAN.md): stack, packages and build order
- [DESIGN.md](DESIGN.md): how it should look

Kaiju is an independent project. It is not affiliated with Apple or with any film studio.
