export interface ConnectionForm {
  id: string;
  name: string;
  host: string;
  port: number | string;
  username: string;
  password: string;
  fingerprint: string;
  useSystemCa: boolean;
  restEnabled: boolean;
  designId: string;
}

export interface ConnectionItem {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  tls?: { fingerprintSha256?: string; useSystemCa?: boolean };
  rest?: { enabled?: boolean };
  designId?: string;
}

export const emptyForm: ConnectionForm = {
  id: "",
  name: "Home",
  host: "",
  port: 443,
  username: "",
  password: "",
  fingerprint: "",
  useSystemCa: false,
  restEnabled: false,
  designId: "",
};

export function formFromConnection(item: ConnectionItem): ConnectionForm {
  return {
    id: item.id,
    name: item.name,
    host: item.host,
    port: item.port,
    username: item.username,
    password: "",
    fingerprint: item.tls?.fingerprintSha256 ?? "",
    useSystemCa: Boolean(item.tls?.useSystemCa),
    restEnabled: Boolean(item.rest?.enabled),
    designId: item.designId ?? "",
  };
}

export function connectionBody(form: ConnectionForm) {
  return {
    id: form.id || undefined,
    name: form.name,
    host: form.host.trim(),
    port: Number(form.port),
    username: form.username.trim(),
    password: form.password,
    tls: {
      fingerprintSha256: form.fingerprint || undefined,
      useSystemCa: form.useSystemCa || undefined,
    },
    rest: { enabled: form.restEnabled },
    primary: true,
    designId: form.designId.trim() || undefined,
  };
}

export function scanAgo(value: string | undefined | null): string {
  if (!value) return "never";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(value).toLocaleDateString();
}
