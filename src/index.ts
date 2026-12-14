#!/usr/bin/env node
import { errorResponsePayload } from "./errors/bot-error.js";
import { runOrchestrator } from "./orchestrator.js";

async function readStdinJson(): Promise<unknown | null> {
  if (process.stdin.isTTY) return null;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return null;
  return JSON.parse(raw) as unknown;
}

async function main() {
  const input = await readStdinJson();
  if (!input) {
    console.error(
      JSON.stringify({
        status: "error",
        error: "JSON attendu sur stdin : { instruction, ... }",
      }),
    );
    process.exit(1);
  }
  try {
    const output = await runOrchestrator(input);
    console.log(JSON.stringify(output, null, 2));
  } catch (err) {
    console.error(JSON.stringify(errorResponsePayload(err), null, 2));
    process.exit(1);
  }
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith("index.js") || process.argv[1].endsWith("index.ts"));

if (isDirectRun) {
  main();
}
