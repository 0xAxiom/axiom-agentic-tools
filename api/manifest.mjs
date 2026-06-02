import { readFileSync } from "fs";
import { join } from "path";

export default function handler(req, res) {
  const manifest = JSON.parse(
    readFileSync(join(process.cwd(), "public/.well-known/agentic/manifest.json"), "utf8")
  );
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.status(200).json(manifest);
}
