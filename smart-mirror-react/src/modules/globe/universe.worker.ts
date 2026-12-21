import { cloud, CLOUD_NAMES } from "./universe";

// The web alone can take several frames to build. Transfer each finished
// cloud's backing store so the renderer can use it without copying points.
for (const name of CLOUD_NAMES) {
  const { data, count } = cloud(name);
  self.postMessage({ name, data, count }, { transfer: [data.buffer as ArrayBuffer] });
}
self.postMessage("ready");
