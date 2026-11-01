import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
let cleaned = 0;
for (const entry of await readdir("public/images", { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".webp")) continue;
  const path = join("public/images", entry.name),
    input = await readFile(path);
  if (
    input.toString("ascii", 0, 4) !== "RIFF" ||
    input.toString("ascii", 8, 12) !== "WEBP"
  )
    throw Error("Invalid WebP asset");
  const chunks = [];
  const compressed = [];
  let removed = false;
  for (let offset = 12; offset < input.length;) {
    if (offset + 8 > input.length) throw Error("Truncated WebP header");
    const size = input.readUInt32LE(offset + 4),
      end = offset + 8 + size + (size % 2);
    if (end > input.length) throw Error("Truncated WebP chunk");
    const tag = input.toString("ascii", offset, offset + 4),
      chunk = Buffer.from(input.subarray(offset, end));
    if (tag === "EXIF" || tag === "XMP ") removed = true;
    else {
      if (tag === "VP8X") chunk[8] &= ~0x0c;
      chunks.push(chunk);
      if (["VP8 ", "VP8L", "ALPH", "ANMF"].includes(tag))
        compressed.push(chunk);
    }
    offset = end;
  }
  if (!removed) continue;
  const body = Buffer.concat([Buffer.from("WEBP"), ...chunks]);
  const header = Buffer.alloc(8);
  header.write("RIFF");
  header.writeUInt32LE(body.length, 4);
  const output = Buffer.concat([header, body]);
  const before = createHash("sha256")
    .update(Buffer.concat(compressed))
    .digest("hex");
  const after = [];
  for (let offset = 12; offset < output.length;) {
    const n = output.readUInt32LE(offset + 4),
      end = offset + 8 + n + (n % 2),
      tag = output.toString("ascii", offset, offset + 4);
    if (["VP8 ", "VP8L", "ALPH", "ANMF"].includes(tag))
      after.push(output.subarray(offset, end));
    offset = end;
  }
  if (
    createHash("sha256").update(Buffer.concat(after)).digest("hex") !== before
  )
    throw Error("Image payload changed");
  await writeFile(path, output);
  cleaned++;
}
console.log(
  "Removed EXIF/XMP from " +
    cleaned +
    " demo assets; compressed image payloads preserved.",
);
