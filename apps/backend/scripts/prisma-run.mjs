import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import dotenv from "dotenv";

dotenv.config();
dotenv.config({ path: resolve(process.cwd(), "../../.env") });

const prismaBin =
  process.platform === "win32"
    ? join(process.cwd(), "node_modules", ".bin", "prisma.CMD")
    : join(process.cwd(), "node_modules", ".bin", "prisma");

const result = spawnSync(prismaBin, process.argv.slice(2), {
  stdio: "inherit",
  shell: process.platform === "win32",
});

process.exit(result.status ?? 1);
