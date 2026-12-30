# Data Waster

A fast, modern, high-efficiency tool to consume mobile or broadband data with real-time network telemetry — powered by high-entropy cryptographic streams that resist modern compression.

**[Live Demo](https://ajaykamble-0.github.io/data-waster/)**

## Features

- **Extreme Dark Telemetry Dashboard**: True-black OLED (`#000000`) theme by default with sharp hairline borders, neon cyan/emerald accents, a built-in Light/Dark toggle, and full responsive mobile layout.
- **Real-Time Throughput Chart**: Smooth HiDPI Canvas graph plotting live Download, Upload, and Total speed over a rolling 60-second window.
- **Dual Mode Support**: Run Download, Upload, or both simultaneously with balanced concurrent streams (`1`–`64`).
- **Auto-Scaling Units & Speed Toggle**: Automatically formats `MB` / `GB` / `TB` and switches cleanly between `MB/s` and `Mbps`.
- **Smart Controls**: One-click target presets (`100 MB` to `50 GB`, plus `∞` infinite mode), connection presets, `Space` start/stop shortcut, and Screen Wake Lock support.
- **Session Telemetry**: Tracks live speed, average speed, peak speed, elapsed time, ETA, active streams, and request count.
- **Multi-Language**: English (`EN`) and Korean (`KO`) switcher with saved preferences in `localStorage`.

## What's Fixed in v2.0

- Replaced previous author branding and links with **Ajay Kamble** (`ajaykamble-0.github.io/data-waster`).
- Fixed **infinite mode (`0 MB`)** download counter going negative and upload workers failing to start.
- Fixed thread splitting edge case when `1` connection is chosen with both Download and Upload enabled.
- Fixed completion overshoot check (`total >= target`) and improved progress bar accuracy.
- Optimized high-entropy random generation for uploads with a reusable 256 KB crypto-random pool for lower CPU usage.

## Local Usage

Serve the repository root with any static HTTP server, for example:

```bash
npx serve .
```

To regenerate the 100 MB high-entropy binary (`data-waste.bin`):

```bash
npm start
```

## Author

Created & maintained by [Ajay Kamble](https://github.com/AjayKamble-0).

## License

MIT License — see [LICENSE](./LICENSE) for original copyright notice.
