export const LOCAL_PLAYER_SESSION_KEY = "futa.player.session.v1";

export interface LocalPlayerSessionV1 {
  schemaVersion: 1;
  kind: "local-guest";
  displayName: string;
}

interface PlayerSessionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SESSION_SCHEMA_VERSION = 1;
const LOCAL_GUEST_KIND = "local-guest";
const SESSION_KEYS = ["displayName", "kind", "schemaVersion"];

export class LocalPlayerSessionStore {
  constructor(private readonly storage: PlayerSessionStorage) {}

  load(): LocalPlayerSessionV1 | null {
    const raw = this.storage.getItem(LOCAL_PLAYER_SESSION_KEY);
    if (raw === null) return null;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      throw new Error("local player session is not valid JSON", { cause: error });
    }

    return assertLocalPlayerSessionV1(parsed);
  }

  saveLocalGuest(displayNameInput: string): LocalPlayerSessionV1 {
    if (typeof displayNameInput !== "string") {
      throw new Error("local guest displayName must be a string");
    }

    const session: LocalPlayerSessionV1 = {
      schemaVersion: SESSION_SCHEMA_VERSION,
      kind: LOCAL_GUEST_KIND,
      displayName: validateDisplayName(displayNameInput.trim()),
    };
    this.storage.setItem(LOCAL_PLAYER_SESSION_KEY, JSON.stringify(session));
    return session;
  }
}

function assertLocalPlayerSessionV1(value: unknown): LocalPlayerSessionV1 {
  if (!isRecord(value)) {
    throw new Error("local player session must be an object");
  }

  const keys = Object.keys(value).sort();
  if (keys.length !== SESSION_KEYS.length || keys.some((key, index) => key !== SESSION_KEYS[index])) {
    throw new Error("local player session contains unknown or missing fields");
  }
  if (value.schemaVersion !== SESSION_SCHEMA_VERSION) {
    throw new Error(`unsupported local player session schema ${String(value.schemaVersion)}`);
  }
  if (value.kind !== LOCAL_GUEST_KIND) {
    throw new Error(`unsupported local player session kind ${String(value.kind)}`);
  }
  if (typeof value.displayName !== "string") {
    throw new Error("local player session displayName must be a string");
  }
  if (value.displayName.trim() !== value.displayName) {
    throw new Error("local player session displayName must already be trimmed");
  }

  return {
    schemaVersion: SESSION_SCHEMA_VERSION,
    kind: LOCAL_GUEST_KIND,
    displayName: validateDisplayName(value.displayName),
  };
}

function validateDisplayName(displayName: string): string {
  const codePointCount = Array.from(displayName).length;
  if (codePointCount < 1 || codePointCount > 8) {
    throw new Error("local guest displayName must contain 1 to 8 Unicode characters");
  }
  return displayName;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
