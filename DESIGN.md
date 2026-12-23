# Kaiju: design

**Direction:** Finder's calm, with one red monster in the room.

The window follows Finder's layout and habits closely. The red and black brand lives in the app icon, the accent
colour and the space view. Everywhere else stays neutral so files are easy to read.

## Rules

- **Original art only.** The logo is a spiked silhouette drawn for Kaiju. No film art, no Apple icons or SF Symbols.
- **Type:** the system face (`system-ui`): San Francisco on a Mac, Segoe UI on Windows, the desktop font on Linux.
  Nothing to ship or license. Sizes 11, 13, 15 and 22px, a tight scale because this is a dense tool.
- **Spacing:** 4px scale. Rows 24px in list view. Radius 6px for rows, 10px for panels.
- **Motion:** feedback only, 120 to 200ms. Quick look grows from the selected file. Reduced motion uses a fade.
- **Signature:** the space view. The biggest folders form a row of dorsal spikes, tallest is largest, with a
  readable ranked list below that carries the same information.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `ground` | `#FFFFFF` | `#1C1B1B` | File area |
| `sidebar` | `#F1EFEF` | `#272525` | Sidebar and toolbar |
| `ink` | `#1B1919` | `#F0EDED` | Text |
| `muted` | `#686262` | `#A69F9F` | Secondary text |
| `line` | `#DDD8D8` | `#3A3636` | Dividers |
| `accent` | `#A50016` | `#D41C36` | Selected row, always with white text |

Measured: all text pairs are 5.2:1 or better. The accent against the file area is 8.0 in light and 3.3 in dark
(`#A50016` was only 2.1 in dark, so dark mode uses a brighter red). Delete and warnings use words and an icon, never red alone, because
red is also the selection colour.

## Layout

    +-----------+------------------------------------------+
    | sidebar   | < >  Folder name     views   search      |
    | Favourites+------------------------------------------+
    | Projects  | tabs                                     |
    | Space     +------------------------------------------+
    | Drives    | files (one or two panes)                 |
    |           +------------------------------------------+
    |           | path bar               items, free space |
    +-----------+------------------------------------------+

Window buttons follow each system: left on macOS, right on Windows and Linux.
