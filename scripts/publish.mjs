import fs from "fs";
import path from "path";

const id = process.argv[2];
if (!id) {
  console.error("Usage: node scripts/publish.mjs <id>");
  process.exit(1);
}

const filePath = path.join(process.cwd(), "src", "data", "articles.json");
const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
const target = data.find((item) => item.id === id);

if (!target) {
  console.error(`ID not found: ${id}`);
  process.exit(1);
}

target.status = "published";
fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
console.log(`Published: ${id}`);
