import { createOwner, disconnect } from "./seed-data";
import { currentYm } from "../src/lib/format";

async function main() {
  const email = process.env.OWNER_EMAIL;
  const name = process.env.OWNER_NAME || "Você";
  const password = process.env.OWNER_PASSWORD;

  if (!email || !password) {
    throw new Error("Defina OWNER_EMAIL e OWNER_PASSWORD antes de rodar o bootstrap");
  }
  if (password.length < 8) {
    throw new Error("OWNER_PASSWORD deve ter ao menos 8 caracteres");
  }

  const result = await createOwner({ email, name, password, ym: currentYm() });
  if (!result.created) {
    console.log(`O usuário ${email} já existe. Nada foi alterado.`);
    return;
  }

  console.log(`OWNER criado: ${email}`);
  console.log(result.seeded ? "Cenário inicial criado." : "Casa criada sem cenário inicial.");
}

main()
  .catch((e) => {
    console.error(e.message || e);
    process.exit(1);
  })
  .finally(disconnect);
