// Lightweight idle Forms worker stub for SolidCraft Mobile & Cloud Studio.
// Avoids instantiating a second duplicate 189 MB WASM module (~320 MB RAM) in the background,
// keeping Android PWA background memory ultra-low so the OS never evicts minimized sessions.
self.addEventListener("message", () => {}, { once: false });
