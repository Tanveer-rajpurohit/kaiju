# Kaiju: design

**Direction:** Finder's calm. Colour belongs to the files, not to the window.

The window follows Finder's layout and habits: grey surfaces, blue for what is selected. Red and black belong to the app
icon and to a theme people can choose. The first version used the logo's red for selection, and the sidebar looked like a warning.

## Rules

- **Original art only.** The logo is a spiked silhouette drawn for Kaiju. No film art, no Apple icons or SF Symbols.
- **Type:** the system face: San Francisco on a Mac, Segoe UI on Windows, the desktop font on Linux. Nothing to ship or
  license. 11, 13, 15 and 22 to 32px for the one number a page is about: a tight scale, because this is a dense tool.
- **Spacing:** 4px scale. List rows 28px, search results 52px. Radius 8px for rows, 14px for the sheet.
- **One ground, one sheet.** The sidebar and toolbar sit on the desk. Files sit on a single raised sheet.
- **Light to run.** The window is drawn without a graphics process, so no blur, no glass and no large shadows.
- **Motion:** feedback only, 120 to 200ms, transform and opacity. Quick look grows from the selected file.
- **Signature:** the space view. The biggest folders form a row of dorsal spikes, tallest is largest, with a
  readable ranked list below that carries the same information.

## Themes

`app/src/themes.ts` holds every colour, and `themes.test.ts` measures the contrast of each theme: 4.5:1 for text.

| Theme | For |
|---|---|
| Match system | Snow by day, Graphite by night. The default |
| Snow | Finder's light greys and blue |
| Paper | Warm and low in glare, for long reading |
| Graphite | Neutral dark, so photos keep their colours |
| Midnight | Deep blue |
| Kaiju | The logo's black and red, only for people who choose it |

| Token | Use |
|---|---|
| `desk`, `sheet`, `raised` | Sidebar and toolbar, files, menus and dialogs |
| `ink`, `muted`, `line` | Text, secondary text, dividers |
| `hover`, `chosen` | Under the pointer, the current place |
| `accent`, `tint` | Selected files with white text, icons and links |

A highlight colour can replace the theme's own. Green, blue and grey in the space view stay the same, always with words.

## File icons

- Apps and shortcuts always show the icon their maker gave them. Photos show themselves.
- A document is a white page with a coloured badge and its type written below. Media and apps are tiles, not pages.
- At 32px and below only the badge is drawn, because a page would be a blur.
- Colours follow what people already know: PDF red, Word blue, Excel green, PowerPoint orange, music pink.
- On Windows, a setting switches documents to the icons of the installed apps.

## Layout

    +-----------+------------------------------------------+
    | Home      | < >  Folder name     views   search      |
    | Favourites| tabs, when there are two or more         |
    | Explore   |+----------------------------+-----------+|
    | Drives    || files (one or two panes)   | details   ||
    |           ||                            |           ||
    |           |+----------------------------+-----------+|
    | Settings  || path                 items, free space ||
    +-----------+------------------------------------------+

Below 860px the sidebar shows only its icons and the details close.
Window buttons follow each system: left on macOS, right on Windows and Linux.
