# Kaiju: design

**Direction:** Finder's calm. Colour belongs to the files, not to the window.

The window follows Finder's layout and habits closely: grey surfaces, blue for what is selected. The red and black
monster is the app icon only. The first version used the logo's red for selection, and the sidebar looked like a warning.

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
| `ground` | `#FFFFFF` | `#1E1E1E` | File area |
| `sidebar` | `#ECECEE` | `#2A2A2C` | Sidebar |
| `bar` | `#F6F6F7` | `#323234` | Toolbar and path bar |
| `ink` | `#1D1D1F` | `#F2F2F4` | Text |
| `muted` | `#636368` | `#A4A4AA` | Secondary text |
| `line` | `#DADADD` | `#3E3E41` | Dividers |
| `chosen` | `#D3D3D7` | `#47474B` | Current place in the sidebar |
| `accent` | `#0A64D6` | `#0A64D6` | Selected files and main buttons, with white text |
| `tint` | `#0A6AE0` | `#4DA3FF` | Sidebar icons |
| `safe`, `choice`, `keep` | green, blue, grey | the same, lighter or darker | Space view, always with the words |

Measured: text pairs are 4.6:1 or better and icons 3.4:1 or better.

## File icons

Each type is told apart by shape and by colour, and the type is written on the page at icon size. The colours follow
what people already know: PDF red, documents blue, spreadsheets green, slides orange, code purple, music pink.
Pictures, video, music and apps are not pages, so they have shapes of their own. Folders are blue.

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
