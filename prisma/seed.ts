import { createOwner, disconnect } from "./seed-data";
import { currentYm } from "../src/lib/format";

async function main() {
  const result = await createOwner({
    email: "demo@minhasfinancas.local",
    name: "Você",
    password: "demo1234",
    ym: currentYm(),
  });

  if (!result.created) {
    console.log("Seed já aplicado.");
    return;
  }

  console.log("Seed criado.");
  console.log("Login demo: demo@minhasfinancas.local / demo1234");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(disconnect);
