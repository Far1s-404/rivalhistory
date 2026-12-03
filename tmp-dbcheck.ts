import { PGlite } from "@electric-sql/pglite";
import { existsSync } from "node:fs";
if (!existsSync("./.data/pg")) { console.log("NO .data/pg FOUND, stop and tell me"); process.exit(2); }
const p = new PGlite("./.data/pg");
p.waitReady
  .then(() => { console.log("DB OPENED OK"); process.exit(0); })
  .catch((e: any) => { console.log("INIT FAILED"); console.log(String(e)); console.log("CAUSE", e && e.cause); process.exit(1); });
