import { generate } from "selfsigned";

export interface GeneratedTls {
  certPem: string;
  keyPem: string;
}

export async function generateSelfSignedTls(commonName = "127.0.0.1"): Promise<GeneratedTls> {
  const pems = await generate([{ name: "commonName", value: commonName }], {
    notAfterDate: new Date(Date.now() + 10 * 365 * 24 * 3600 * 1000),
    keyType: "ec",
    curve: "P-256",
    algorithm: "sha256",
    extensions: [
      { name: "basicConstraints", cA: false },
      { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
      { name: "extKeyUsage", serverAuth: true },
      {
        name: "subjectAltName",
        altNames: [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
        ],
      },
    ],
  });
  return { certPem: pems.cert, keyPem: pems.private };
}
