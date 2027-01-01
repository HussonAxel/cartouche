// Pilote la vraie appli par le protocole de débogage de Chromium. Usage : node scripts/essai-appli.cjs <scenario.cjs> [arguments]
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
if (!process.env.CARTOUCHE_DATA_DIR) throw new Error("CARTOUCHE_DATA_DIR est obligatoire pour les essais.");
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const texteSur = (valeur) => {
  const hex = Buffer.from(String(valeur ?? ""), "utf8").toString("hex");
  if (!/^([0-9a-f]{2})*$/.test(hex)) throw new Error("Texte d'essai invalide.");
  return `new TextDecoder().decode(Uint8Array.from("${hex}".match(/../g) ?? [], (paire) => Number.parseInt(paire, 16)))`;
};

(async () => {
  const exe = process.env.CARTOUCHE_EXE; // pour essayer la version installée
  const p = spawn(
    exe || require("electron"),
    [...(exe ? [] : [path.join(__dirname, "..")]), "--remote-debugging-port=9333"],
    { stdio: "inherit" },
  );
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await attendre(300);
    try {
      page = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((x) => x.type === "page");
    } catch {}
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  const att = new Map();
  ws.onmessage = (m) => {
    let d;
    try {
      d = JSON.parse(m.data);
    } catch {
      return;
    }
    const id = d?.id;
    if (!Number.isInteger(id) || !att.has(id)) return;
    const suite = att.get(id);
    att.delete(id);
    if (typeof suite === "function") suite(d.result ?? d);
  };
  const cdp = (method, params = {}) =>
    new Promise((r) => {
      att.set(++n, r);
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const js = async (expression) => {
    const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const cliquer = (t) =>
    js(
      `(()=>{const t=${texteSur(t)};const b=[...document.querySelectorAll("dialog[open] button, button")].find((b)=>b.textContent.trim().startsWith(t)&&!b.disabled);if(!b)throw new Error("Bouton absent");b.click()})()`,
    );
  const image = async (f) =>
    fs.writeFileSync(f, Buffer.from((await cdp("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const etat = async () => (await js("window.cartouche.action('etat')")).valeur;
  const jusqua = async (f, s) => {
    for (let i = 0; i < s * 4; i++) {
      if (f(await etat())) return true;
      await attendre(250);
    }
    return false;
  };
  await attendre(1000);
  try {
    await require(path.resolve(process.argv[2]))({
      cdp,
      js,
      cliquer,
      image,
      etat,
      jusqua,
      attendre,
      args: process.argv.slice(3),
    });
  } catch (e) {
    console.error("ÉCHEC", e);
    process.exitCode = 1;
  }
  await cdp("Browser.close");
  await attendre(1000);
  p.kill();
  process.exit();
})();
