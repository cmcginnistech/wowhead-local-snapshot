import { capture } from "./capture.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const snapshotsDir = path.join(rootDir, "snapshots");
const url = process.argv[2];

if (!url) {
  console.error("Usage: node src/cli.js <wowhead url>");
  process.exit(1);
}

try {
  const result = await capture(url, {
    snapshotsDir,
    onStatus: (message) => console.log(message),
  });
  console.log(result.filePath);
  console.log(`${result.title}`);
  console.log(`${(result.bytes / 1024).toFixed(0)} KB, ${result.tooltips} tooltips`);
} catch (error) {
  console.error(error.message || error);
  process.exit(1);
}
