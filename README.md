# Kaiju

A file explorer for Windows, Linux and macOS, written in Rust. It feels like Finder, understands code projects,
and shows what is eating your disk.

**Status:** in progress. Browsing, search, file actions with undo, and the space view work. [SPEC.md](SPEC.md) shows
what is left.

## Try it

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
