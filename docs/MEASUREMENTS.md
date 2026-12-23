# Measurements

Taken on 23 December 2026 on one Windows 11 laptop with 8 GB of memory. Other computers will differ.

## Memory

Private working set, 9 seconds after opening one window, three runs each. Kaiju's number includes every process it
starts, the web view too. Kaiju was measured twice, the second time on the final build.

| | Runs | What it covers |
|---|---|---|
| Kaiju | 77.7, 73.4, 78.0 MB, then 80.7, 94.8, 73.8 MB | The whole app, on its home page |
| Windows Explorer | 98.0, 83.2, 81.3 MB | Only what one more window adds, on the home folder |

An earlier set measured 74.4 MB for an Explorer window. So one Kaiju window takes about the same as one Explorer
window. It is not clearly lighter. Explorer also runs the taskbar and is always loaded, so using Kaiju adds to it and does not
replace it.

Of Kaiju's memory about 4 MB is its own Rust process. The rest is the system's web view.

## Drawing without the graphics process

| | Memory | Scrolling System32, median frame |
|---|---|---|
| With it | 96 to 120 MB | 7.2 ms |
| Without it, as shipped | 73 to 95 MB | 6.9 ms |

## Other

- Processor use 9 seconds after opening: 0.00 to 1.05 seconds in 3 seconds, across six runs.
- Installer: 2.4 MB.
- Measuring a home folder of 86 GB and 871,455 files: 26 seconds.
