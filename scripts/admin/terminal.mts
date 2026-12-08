/** Saisies au clavier des scripts d'administration (jamais de secret en argument). */
import { createInterface } from "node:readline/promises";

export function fail(message: string): never {
  console.error(`\nRefus : ${message}`);
  process.exit(1);
}

/** Question visible ; `fallback` si l'utilisateur valide sans rien taper. */
export async function ask(question: string, fallback = ""): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim() || fallback;
  } finally {
    rl.close();
  }
}

/** Lit une ligne sans l'afficher (mode brut du terminal). */
export function askHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) fail("terminal interactif requis pour saisir un mot de passe.");
  return new Promise((resolve, reject) => {
    let value = "";
    const done = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") return (done(), resolve(value));
        if (char === "\u0003") return (done(), reject(new Error("Saisie annulée.")));
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    process.stdout.write(prompt);
    stdin.setEncoding("utf8");
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("data", onData);
  });
}
