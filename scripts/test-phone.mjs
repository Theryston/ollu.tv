import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:tls";

if (process.env.PLAYWRIGHT_BASE_URL || process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
  throw new Error("Phone checks require the local Playwright servers and certificate verification.");
}

const home = mkdtempSync(join(tmpdir(), "ollu-phone-"));
const host = "127.0.0.1";

// Only the test browser's temporary profile and this test's child processes
// trust the ephemeral issuer. Keep the developer's trust store unchanged.
function certificate() {
  const openssl = (...args) => execFileSync("openssl", args, { cwd: home });
  const key = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-sha256"];
  openssl("req", "-x509", ...key, "-days", "1", "-subj", "/CN=Ollu temporary QA root",
    "-keyout", "ca.key", "-out", "ca.pem", "-addext", "basicConstraints=critical,CA:TRUE,pathlen:0",
    "-addext", "keyUsage=critical,keyCertSign,cRLSign");
  openssl("req", "-new", ...key, "-subj", `/CN=${host}`, "-keyout", "site.key", "-out", "site.csr",
    "-addext", `subjectAltName=IP:${host}`, "-addext", "basicConstraints=critical,CA:FALSE", "-addext", "extendedKeyUsage=serverAuth");
  openssl("x509", "-req", "-in", "site.csr", "-CA", "ca.pem", "-CAkey", "ca.key",
    "-copy_extensions", "copy", "-days", "1", "-sha256", "-out", "site.pem");
  unlinkSync(join(home, "ca.key"));
  openssl("verify", "-CAfile", "ca.pem", "-purpose", "sslserver", "-verify_ip", host, "site.pem");
  const nss = join(home, ".pki/nssdb");
  mkdirSync(nss, { recursive: true });
  mkdirSync(join(home, ".local/share/pki"), { recursive: true });
  symlinkSync(nss, join(home, ".local/share/pki/nssdb"));
  execFileSync("certutil", ["-N", "-d", "sql:" + nss, "--empty-password"]);
  execFileSync("certutil", ["-A", "-d", "sql:" + nss, "-n", "Ollu temporary QA root", "-t", "C,,", "-i", join(home, "ca.pem")]);
  return { cert: readFileSync(join(home, "site.pem")), key: readFileSync(join(home, "site.key")) };
}

// Forward HTTP/1.1 sessions, including WebSocket upgrades, on loopback only.
async function relay(credentials, port, protocol) {
  const server = createServer({ ...credentials, ALPNProtocols: ["http/1.1"] }, client => {
    const backend = connect({ host, port });
    client.on("error", () => backend.destroy()).on("close", () => backend.destroy());
    backend.on("error", () => client.destroy()).on("close", () => client.destroy());
    client.pipe(backend).pipe(client);
  });
  server.listen(0, host);
  await once(server, "listening");
  server.unref();
  return `${protocol}://${host}:${server.address().port}`;
}

try {
  const credentials = certificate();
  const child = spawn("nub", ["run", "test:browser", "--config=playwright.phone.config.ts", ...process.argv.slice(2)], {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_EXTRA_CA_CERTS: join(home, "ca.pem"),
      OLLU_PHONE_HOME: home,
      OLLU_PHONE_WEB: await relay(credentials, 3410, "https"),
      OLLU_PHONE_API: await relay(credentials, 3411, "https"),
      OLLU_PHONE_LIVEKIT: await relay(credentials, 17880, "wss"),
    },
  });
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => child.kill(signal));
  const [status] = await once(child, "exit");
  process.exitCode = status ?? 1;
} finally {
  rmSync(home, { recursive: true, force: true });
}
