# Measurements

Taken on 23 December 2026 on one Windows 11 laptop with 8 GB of memory. Other computers will differ.

## Memory

Private working set, 9 seconds after opening one window, three runs each. Kaiju's number includes every process it
starts, the web view too.

| | Runs | What it covers |
|---|---|---|
| Kaiju | 77.7, 73.4, 78.0 MB | The whole app, on its home page |
| Windows Explorer | 98.0, 83.2, 81.3 MB | Only what one more window adds, on the home folder |

An earlier set measured 74.4 MB for an Explorer window. So one Kaiju window takes about the same as one Explorer
window, or a little less. Explorer also runs the taskbar and is always loaded, so using Kaiju adds to it and does not
replace it.

Of Kaiju's memory about 4 MB is its own Rust process. The rest is the system's web view.

## Drawing without the graphics process

| | Memory | Scrolling System32, median frame |
|---|---|---|
| With it | 96 to 120 MB | 7.2 ms |
| Without it, as shipped | 73 to 78 MB | 6.9 ms |

## Other

- Processor use while idle: 0.00 to 0.38 seconds in 3 seconds.
- Installer: 2.4 MB.
- Measuring a home folder of 86 GB and 871,455 files: 26 seconds.
